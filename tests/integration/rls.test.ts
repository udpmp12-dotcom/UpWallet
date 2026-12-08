import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { createSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/tenant-context";
import { addStamp } from "@/modules/transactions/service";
import { registerDevice } from "@/modules/wallet/service";
import { saveLogo } from "@/modules/tenants/service";
import sharp from "sharp";
import { adminSql, makeCard, makeStaff, makeTenantWithProgram } from "../helpers/db";
import { ctx } from "../helpers/request-context";

type World = Awaited<ReturnType<typeof makeWorld>>;
let A: World, B: World;

async function makeWorld(label: string) {
  const t = await makeTenantWithProgram();
  const { cardId } = await makeCard(t.tenantId, `Cliente ${label}`);
  const { staffId } = await makeStaff(t.tenantId, `emp${label}`);
  await addStamp(t.tenantId, staffId, cardId, crypto.randomUUID());
  await registerDevice(t.tenantId, cardId, `device-${label}-12345678`, "abcdef0123456789abcdef");
  await saveLogo(t.tenantId, await sharp({ create: { width: 100, height: 100, channels: 3, background: "#336699" } }).png().toBuffer());
  await adminSql().unsafe(`insert into subscriptions(tenant_id, stripe_customer_id) values ($1, $2)`, [t.tenantId, `cus_${label}${Date.now()}`]);
  ctx.cookies.clear();
  await createSession({ tenantId: t.tenantId, staffId: t.ownerId, role: "owner" });
  return { ...t, cardId, staffId };
}

beforeAll(async () => {
  A = await makeWorld("a");
  B = await makeWorld("b");
});

const count = async (ctxTenant: string | null, table: string, where: string) => {
  const q = sql.raw(`select count(*)::int as n from ${table} where ${where}`);
  const rows = (ctxTenant ? await withTenant(ctxTenant, (tx) => tx.execute(q)) : await db.execute(q)) as unknown as { n: number }[];
  return rows[0]!.n;
};

// tabla -> columna que identifica al negocio
const TABLES: [string, string][] = [
  ["tenants", "id"], ["staff", "tenant_id"], ["sessions", "tenant_id"], ["programs", "tenant_id"], ["customers", "tenant_id"],
  ["cards", "tenant_id"], ["transactions", "tenant_id"], ["wallet_registrations", "tenant_id"], ["tenant_logos", "tenant_id"], ["subscriptions", "tenant_id"],
];

describe("aislamiento por negocio (RLS) en TODAS las tablas", () => {
  it("la app corre como un rol sin privilegios", async () => {
    const [r] = (await db.execute(sql`select current_user as u, (select rolsuper or rolbypassrls from pg_roles where rolname = current_user) as bypass`)) as unknown as { u: string; bypass: boolean }[];
    expect(r).toEqual({ u: "app_user", bypass: false });
  });

  it.each(TABLES)("%s: A ve lo suyo, no ve lo de B, y sin negocio fijado no ve nada", async (table, col) => {
    expect(await count(A.tenantId, table, `${col} = '${A.tenantId}'`)).toBeGreaterThan(0);
    expect(await count(A.tenantId, table, `${col} = '${B.tenantId}'`)).toBe(0);
    expect(await count(B.tenantId, table, `${col} = '${A.tenantId}'`)).toBe(0);
    expect(await count(null, table, "true")).toBe(0);
  });

  it.each(TABLES.filter(([t]) => t !== "tenants"))("%s: no se puede insertar a nombre de otro negocio", async (table) => {
    // Cada INSERT usa tenant_id de B estando en el contexto de A: RLS (WITH CHECK) debe frenarlo antes que cualquier otra cosa
    const stmts: Record<string, string> = {
      staff: `insert into staff(tenant_id, role, name, secret_hash) values ('${B.tenantId}', 'staff', 'x', 'h')`,
      sessions: `insert into sessions(token_hash, tenant_id, staff_id, expires_at) values ('h', '${B.tenantId}', '${B.staffId}', now() + interval '1 day')`,
      programs: `insert into programs(tenant_id, type, name, rules) values ('${B.tenantId}', 'stamps', 'x', '{}')`,
      customers: `insert into customers(tenant_id, name, phone, consent_at) values ('${B.tenantId}', 'x', '5551112222', now())`,
      cards: `insert into cards(tenant_id, program_id, customer_id, access_token_hash) values ('${B.tenantId}', '${B.programId}', '${B.cardId}', 'h')`,
      transactions: `insert into transactions(tenant_id, card_id, staff_id, type, amount, idempotency_key) values ('${B.tenantId}', '${B.cardId}', '${B.staffId}', 'stamp', 1, 'k')`,
      wallet_registrations: `insert into wallet_registrations(tenant_id, card_id, device_id, push_token) values ('${B.tenantId}', '${B.cardId}', 'dev', 'tok')`,
      tenant_logos: `insert into tenant_logos(tenant_id, png) values ('${B.tenantId}', '\\x00')`,
      subscriptions: `insert into subscriptions(tenant_id, stripe_customer_id) values ('${B.tenantId}', 'cus_hack')`,
    };
    const err = await withTenant(A.tenantId, (tx) => tx.execute(sql.raw(stmts[table]!))).then(
      () => null,
      (e: { cause?: { message?: string }; message: string }) => e.cause?.message ?? e.message,
    );
    // Debe ser EXACTAMENTE la politica de RLS: otro error (FK, formato...) significaria que la prueba no ejercita el aislamiento
    expect(err).toMatch(/row-level security/i);
  });

  it("UPDATE y DELETE de A sobre filas de B afectan 0 filas", async () => {
    const upd = (await withTenant(A.tenantId, (tx) => tx.execute(sql.raw(`update programs set name = 'HACK' where tenant_id = '${B.tenantId}' returning id`)))) as unknown as unknown[];
    expect(upd).toHaveLength(0);
    const del = (await withTenant(A.tenantId, (tx) => tx.execute(sql.raw(`delete from customers where tenant_id = '${B.tenantId}' returning id`)))) as unknown as unknown[];
    expect(del).toHaveLength(0);
    expect((await adminSql().unsafe(`select name from programs where tenant_id = $1`, [B.tenantId]))[0]!.name).toBe("Tarjeta");
  });
});

describe("integridad entre negocios (llaves compuestas)", () => {
  it("una tarjeta no puede apuntar al programa o cliente de otro negocio, ni con permisos de dueno", async () => {
    await expect(adminSql().unsafe(`insert into cards(tenant_id, program_id, customer_id, access_token_hash) values ($1, $2, (select customer_id from cards where id = $3), 'x1')`, [A.tenantId, B.programId, A.cardId])).rejects.toThrow(/cards_program_tenant_fk/);
    await expect(adminSql().unsafe(`insert into cards(tenant_id, program_id, customer_id, access_token_hash) values ($1, $2, (select customer_id from cards where id = $3), 'x2')`, [A.tenantId, A.programId, B.cardId])).rejects.toThrow(/cards_customer_tenant_fk/);
  });
  it("un movimiento no puede usar el empleado ni la tarjeta de otro negocio", async () => {
    await expect(adminSql().unsafe(`insert into transactions(tenant_id, card_id, staff_id, type, amount, idempotency_key) values ($1, $2, $3, 'stamp', 1, 'cross1')`, [A.tenantId, A.cardId, B.staffId])).rejects.toThrow(/transactions_staff_tenant_fk/);
    await expect(adminSql().unsafe(`insert into transactions(tenant_id, card_id, staff_id, type, amount, idempotency_key) values ($1, $2, $3, 'stamp', 1, 'cross2')`, [A.tenantId, B.cardId, A.staffId])).rejects.toThrow(/transactions_card_tenant_fk/);
  });
});

describe("el ledger es inmutable y consistente", () => {
  const ins = (type: string, amount: number, key: string) =>
    withTenant(A.tenantId, (tx) => tx.execute(sql.raw(`insert into transactions(tenant_id, card_id, staff_id, type, amount, idempotency_key) values ('${A.tenantId}', '${A.cardId}', '${A.staffId}', '${type}', ${amount}, '${key}')`)));

  it("app_user no puede UPDATE ni DELETE (permisos)", async () => {
    await expect(withTenant(A.tenantId, (tx) => tx.execute(sql`update transactions set amount = 99`))).rejects.toThrow();
    await expect(withTenant(A.tenantId, (tx) => tx.execute(sql`delete from transactions`))).rejects.toThrow();
  });
  it("el signo del monto debe corresponder al tipo", async () => {
    await expect(ins("stamp", -1, "s1")).rejects.toThrow();
    await expect(ins("redeem", 3, "s2")).rejects.toThrow();
    await expect(ins("adjust", 0, "s3")).rejects.toThrow();
    await expect(ins("adjust", -2, "s4")).resolves.toBeDefined();
  });
  it("la clave de idempotencia es unica por negocio", async () => {
    await ins("adjust", 1, "dup-key");
    await expect(ins("adjust", 1, "dup-key")).rejects.toThrow();
  });
});

describe("funciones SECURITY DEFINER (unico camino sin negocio fijado)", () => {
  const call = async (q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as Record<string, unknown>[];

  it("slug -> id solo devuelve el id", async () => {
    expect((await call(sql`select auth_tenant_id_by_slug(${A.slug}) as id`))[0]!.id).toBe(A.tenantId);
    expect((await call(sql`select auth_tenant_id_by_slug('no-existe') as id`))[0]!.id).toBeNull();
  });
  it("buscar dueno por email devuelve solo owners, sin importar mayusculas", async () => {
    expect(await call(sql`select * from auth_owner_by_email(${A.email.toUpperCase()})`)).toHaveLength(1);
    expect(await call(sql`select * from auth_owner_by_email('emp@no.com')`)).toHaveLength(0);
  });
  it("la sesion resuelve mientras es valida y deja de hacerlo al expirar o desactivar al empleado", async () => {
    const T = await makeTenantWithProgram();
    const { staffId } = await makeStaff(T.tenantId, "sess1");
    const { hash } = { hash: `h-${Date.now()}` };
    await adminSql().unsafe(`insert into sessions(token_hash, tenant_id, staff_id, expires_at) values ($1, $2, $3, now() + interval '1 hour')`, [hash, T.tenantId, staffId]);
    expect(await call(sql`select * from auth_session_lookup(${hash})`)).toHaveLength(1);
    await adminSql().unsafe(`update sessions set expires_at = now() - interval '1 second' where token_hash = $1`, [hash]);
    expect(await call(sql`select * from auth_session_lookup(${hash})`)).toHaveLength(0);
    await adminSql().unsafe(`update sessions set expires_at = now() + interval '1 hour' where token_hash = $1`, [hash]);
    await adminSql().unsafe(`update staff set active = false where id = $1`, [staffId]);
    expect(await call(sql`select * from auth_session_lookup(${hash})`)).toHaveLength(0);
  });
  it("tenant por tarjeta", async () => {
    expect((await call(sql`select auth_tenant_id_by_card(${A.cardId}::uuid) as id`))[0]!.id).toBe(A.tenantId);
  });
  it("las funciones no estan abiertas a PUBLIC", async () => {
    const rows = (await adminSql().unsafe(`select has_function_privilege('public', 'auth_session_lookup(text)', 'execute') as p`))[0]!;
    expect(rows.p).toBe(false);
  });
});

describe("stripe_events", () => {
  it("la app puede registrar y leer eventos pero no modificarlos ni borrarlos", async () => {
    const id = `evt_rls_${Date.now()}`;
    await db.execute(sql`insert into stripe_events(id, type) values (${id}, 'x')`);
    expect(((await db.execute(sql`select id from stripe_events where id = ${id}`)) as unknown as unknown[]).length).toBe(1);
    await expect(db.execute(sql`update stripe_events set type = 'y' where id = ${id}`)).rejects.toThrow();
    await expect(db.execute(sql`delete from stripe_events where id = ${id}`)).rejects.toThrow();
  });
});
