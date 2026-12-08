import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant-context";
import { env } from "@/lib/env";
import { sessions } from "@/modules/staff/schema";

export type Session = { staffId: string; tenantId: string; role: "owner" | "staff" };

const isProd = env.NODE_ENV === "production";
// __Host- exige Secure, que no funciona en http://localhost en todos los navegadores
const COOKIE = isProd ? "__Host-session" : "session";

const TTL_MS = { owner: 7 * 24 * 3600_000, staff: 12 * 3600_000 } as const;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(s: Session): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS[s.role]);

  await withTenant(s.tenantId, (tx) =>
    tx.insert(sessions).values({ tokenHash: hashToken(token), tenantId: s.tenantId, staffId: s.staffId, expiresAt }),
  );

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Sesion actual o null. Cacheada por request. */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;

  // Funcion SECURITY DEFINER: se necesita antes de conocer el tenant
  const rows = await db.execute(sql`select * from auth_session_lookup(${hashToken(token)})`);
  const row = rows[0] as { staff_id: string; tenant_id: string; role: "owner" | "staff" } | undefined;
  return row ? { staffId: row.staff_id, tenantId: row.tenant_id, role: row.role } : null;
});

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  const session = await getSession();
  if (token && session) {
    await withTenant(session.tenantId, (tx) =>
      tx.delete(sessions).where(sql`${sessions.tokenHash} = ${hashToken(token)}`),
    );
  }
  jar.delete(COOKIE);
}
