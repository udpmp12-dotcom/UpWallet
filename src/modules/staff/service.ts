import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { DUMMY_HASH, hashSecret, verifySecret } from "@/lib/auth/password";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant-context";
import { AppError, isUniqueViolation } from "@/lib/errors";
import { isWithinLimit } from "@/modules/billing/plans";
import { getEntitlements } from "@/modules/billing/service";
import { staff } from "./schema";
import type { CreateStaffInput } from "./validators";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

type Candidate = {
  id: string;
  secretHash: string;
  active: boolean;
  lockedUntil: Date | null;
};

/**
 * Verifica el secreto y lleva el conteo de fallos con bloqueo temporal.
 * Si el usuario no existe o esta bloqueado/inactivo, igual se hace una verificacion
 * (contra un hash de relleno) para no revelar nada por el tiempo de respuesta.
 */
async function checkSecret(tenantId: string | null, c: Candidate | null, secret: string): Promise<boolean> {
  const blocked = !c || !c.active || (c.lockedUntil !== null && c.lockedUntil > new Date());
  const ok = await verifySecret(secret, c && !blocked ? c.secretHash : DUMMY_HASH);

  if (c && tenantId && !blocked) {
    await withTenant(tenantId, (tx) =>
      tx
        .update(staff)
        .set(
          ok
            ? { failedAttempts: 0, lockedUntil: null }
            : {
                failedAttempts: sql`${staff.failedAttempts} + 1`,
                lockedUntil: sql`case when ${staff.failedAttempts} + 1 >= ${MAX_ATTEMPTS}
                  then now() + make_interval(mins => ${LOCK_MINUTES}) else null end`,
              },
        )
        .where(eq(staff.id, c.id)),
    );
  }
  return ok && !blocked;
}

/** Login de dueno por email + password. */
export async function authenticateOwner(email: string, password: string) {
  const rows = await db.execute(sql`select * from auth_owner_by_email(${email})`);
  const r = rows[0] as
    | { id: string; tenant_id: string; secret_hash: string; active: boolean; locked_until: string | null }
    | undefined;

  const candidate: Candidate | null = r
    ? {
        id: r.id,
        secretHash: r.secret_hash,
        active: r.active,
        // db.execute devuelve timestamps como texto
        lockedUntil: r.locked_until ? new Date(r.locked_until) : null,
      }
    : null;

  const ok = await checkSecret(r?.tenant_id ?? null, candidate, password);
  return ok && r ? { tenantId: r.tenant_id, staffId: r.id, role: "owner" as const } : null;
}

/** Login de empleado por negocio (slug) + username + PIN. */
export async function authenticateStaff(tenantSlug: string, username: string, pin: string) {
  const idRows = await db.execute(sql`select auth_tenant_id_by_slug(${tenantSlug}) as id`);
  const tenantId = (idRows[0] as { id: string | null } | undefined)?.id ?? null;

  const row = tenantId
    ? await withTenant(tenantId, async (tx) => {
        const [s] = await tx
          .select()
          .from(staff)
          .where(and(eq(staff.username, username), eq(staff.role, "staff")));
        return s ?? null;
      })
    : null;

  const ok = await checkSecret(
    tenantId,
    row && { id: row.id, secretHash: row.secretHash, active: row.active, lockedUntil: row.lockedUntil },
    pin,
  );
  return ok && tenantId && row ? { tenantId, staffId: row.id, role: "staff" as const } : null;
}

/** El owner da de alta empleados de SU negocio (tenantId viene de la sesion, nunca del cliente). */
/** Empleados activos (el owner no cuenta contra el limite del plan). */
export async function countActiveStaff(tenantId: string): Promise<number> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(staff)
      .where(and(eq(staff.role, "staff"), eq(staff.active, true))),
  );
  return row?.n ?? 0;
}

async function assertStaffRoom(tenantId: string) {
  const { limits } = await getEntitlements(tenantId);
  if (!isWithinLimit(limits.maxStaff, await countActiveStaff(tenantId))) {
    throw new AppError("limit_reached", "Llegaste al limite de empleados de tu plan. Mejora a Pro para agregar mas");
  }
}

export async function createStaff(tenantId: string, input: CreateStaffInput) {
  await assertStaffRoom(tenantId);
  const secretHash = await hashSecret(input.pin);
  try {
    const [row] = await withTenant(tenantId, (tx) =>
      tx
        .insert(staff)
        .values({ tenantId, role: "staff", name: input.name, username: input.username, secretHash })
        .returning({ id: staff.id }),
    );
    return row!.id;
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("username_taken", "Ese usuario ya existe");
    throw e;
  }
}

export async function getStaffMember(tenantId: string, staffId: string) {
  return withTenant(tenantId, async (tx) => {
    const [s] = await tx
      .select({ id: staff.id, name: staff.name, role: staff.role })
      .from(staff)
      .where(eq(staff.id, staffId));
    return s ?? null;
  });
}

export async function listStaff(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select({ id: staff.id, name: staff.name, username: staff.username, role: staff.role, active: staff.active })
      .from(staff)
      .orderBy(staff.createdAt),
  );
}

export async function setStaffActive(tenantId: string, staffId: string, active: boolean) {
  if (active) await assertStaffRoom(tenantId); // reactivar tambien ocupa un lugar del plan
  await withTenant(tenantId, (tx) =>
    // Nunca desactivar owners desde aqui
    tx
      .update(staff)
      .set({ active })
      .where(and(eq(staff.id, staffId), eq(staff.role, "staff"))),
  );
}
