import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { hashSecret } from "@/lib/auth/password";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant-context";
import type { Email } from "@/lib/email";
import { env } from "@/lib/env";
import { passwordResets } from "./schema";

export const RESET_TTL_MS = 60 * 60_000; // el enlace dura 1 hora

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Crea un enlace de recuperacion para el dueno con ese email. Devuelve el token (solo existe aqui y en el correo) o null
 * si no hay un dueno activo con ese email. Un enlace nuevo invalida los anteriores.
 */
export async function createPasswordReset(email: string): Promise<{ token: string } | null> {
  const rows = await db.execute(sql`select * from auth_owner_by_email(${email})`);
  const r = rows[0] as { id: string; tenant_id: string; active: boolean } | undefined;
  if (!r || !r.active) return null;

  const token = randomBytes(32).toString("base64url");
  await withTenant(r.tenant_id, async (tx) => {
    await tx.delete(passwordResets).where(eq(passwordResets.staffId, r.id));
    await tx.insert(passwordResets).values({
      tokenHash: hashToken(token),
      tenantId: r.tenant_id,
      staffId: r.id,
      expiresAt: new Date(Date.now() + RESET_TTL_MS),
    });
  });
  return { token };
}

/** Cambia la contrasena con un enlace de un solo uso. Cierra todas las sesiones del dueno. false = enlace invalido o vencido. */
export async function resetPassword(token: string, newPassword: string): Promise<boolean> {
  const secretHash = await hashSecret(newPassword);
  const rows = await db.execute(sql`select auth_password_reset_consume(${hashToken(token)}, ${secretHash}) as ok`);
  return (rows[0] as { ok: boolean } | undefined)?.ok === true;
}

export function resetEmail(to: string, token: string): Email {
  const url = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/restablecer/${token}`;
  const text = `Hola,\n\nPediste cambiar tu contrasena de UpWallet. Abre este enlace (dura 1 hora y solo sirve una vez):\n\n${url}\n\nSi no fuiste tu, ignora este correo: tu contrasena sigue igual.\n\nUpWallet`;
  const html = `<p>Hola,</p><p>Pediste cambiar tu contraseña de UpWallet. El enlace dura 1 hora y solo sirve una vez:</p><p><a href="${url}">Cambiar mi contraseña</a></p><p>Si no fuiste tú, ignora este correo: tu contraseña sigue igual.</p><p>UpWallet</p>`;
  return { to, subject: "Cambia tu contraseña de UpWallet", text, html };
}
