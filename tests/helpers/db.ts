import postgres from "postgres";

let admin: ReturnType<typeof postgres> | null = null;

/** Conexion de administrador a la base de pruebas (dueno de las tablas): para sembrar datos y leer lo que la app no puede. */
export function adminSql() {
  admin ??= postgres(process.env.TEST_DB_ADMIN_URL!, { max: 3, onnotice: () => undefined });
  return admin;
}

export async function closeAdmin() {
  await admin?.end();
  admin = null;
}

const created: string[] = [];
let counter = 0;

/** Negocio nuevo con su dueno, creado con el servicio real. Cada prueba usa los suyos: no comparten datos. */
export async function makeTenant(label = "t") {
  const { createTenantWithOwner } = await import("@/modules/tenants/service");
  const n = `${label}${process.pid}${Date.now().toString(36)}${counter++}`.toLowerCase().replace(/[^a-z0-9]/g, "");
  const password = "TestPass-2026-local";
  const email = `${n}@test.local`;
  const slug = `neg-${n}`.slice(0, 40);
  const { tenantId, staffId } = await createTenantWithOwner({ tenantName: `Negocio ${label}`, slug, ownerName: "Dueno", email, password });
  created.push(tenantId);
  return { tenantId, ownerId: staffId, slug, email, password };
}

/** Negocio con programa de sellos activo. */
export async function makeTenantWithProgram(opts: { required?: number; cooldown?: number } = {}) {
  const t = await makeTenant();
  const { createProgram } = await import("@/modules/programs/service");
  const programId = await createProgram(t.tenantId, {
    name: "Tarjeta",
    stampsRequired: opts.required ?? 5,
    rewardName: "Premio",
    cooldownMinutes: opts.cooldown ?? 0,
  });
  return { ...t, programId };
}

let phone = 5_550_000_000 + Math.floor(Math.random() * 1_000_000);
export const nextPhone = () => String(phone++);

/** Cliente con tarjeta, creado por el flujo real de alta. */
export async function makeCard(tenantId: string, name = "Cliente") {
  const { claimCard } = await import("@/modules/customers/service");
  const { getCardByToken } = await import("@/modules/customers/service");
  const { token } = await claimCard(tenantId, { name, phone: nextPhone(), email: undefined, consent: "on" });
  const card = await getCardByToken(tenantId, token);
  return { token, cardId: card!.cardId };
}

export async function makeStaff(tenantId: string, username = "emp1", pin = "123456") {
  const { createStaff } = await import("@/modules/staff/service");
  const id = await createStaff(tenantId, { name: `Emp ${username}`, username, pin });
  return { staffId: id, username, pin };
}

export async function cleanupTenants() {
  if (created.length === 0) return;
  const ids = created.splice(0);
  // Las tablas con FK sin cascade (staff <- transactions) exigen borrar el ledger primero
  await adminSql().unsafe(`delete from transactions where tenant_id = any($1)`, [ids]);
  await adminSql().unsafe(`delete from tenants where id = any($1)`, [ids]);
}
