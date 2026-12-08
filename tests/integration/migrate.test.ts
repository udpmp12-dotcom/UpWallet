import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as { entries: unknown[] };
const maintenance = () => {
  const u = new URL(process.env.TEST_DB_ADMIN_URL!);
  u.pathname = "/postgres";
  return u;
};
const dbUrl = (name: string) => {
  const u = maintenance();
  u.pathname = `/${name}`;
  return u.toString();
};
const run = (env: Record<string, string>) =>
  spawnSync(process.execPath, ["scripts/migrate.mjs"], { env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });

const created: string[] = [];
const newDb = async () => {
  const name = `loyalty_mig_${process.pid}_${Date.now().toString(36)}`;
  const admin = postgres(maintenance().toString(), { max: 1 });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  created.push(name);
  return name;
};
afterAll(async () => {
  const admin = postgres(maintenance().toString(), { max: 1, onnotice: () => undefined });
  for (const n of created) await admin.unsafe(`drop database if exists ${n} with (force)`);
  await admin.end();
});

describe("scripts/migrate.mjs (migraciones de produccion)", () => {
  it("aplica todas las migraciones en una base vacia y es idempotente", async () => {
    const name = await newDb();
    const first = run({ DATABASE_MIGRATION_URL: dbUrl(name) });
    expect(first.status).toBe(0);
    expect(first.stdout).toContain("Migraciones aplicadas");

    const sql = postgres(dbUrl(name), { max: 1 });
    const tables = (await sql`select tablename from pg_tables where schemaname = 'public'`).map((r) => r.tablename);
    for (const t of ["tenants", "staff", "sessions", "programs", "customers", "cards", "transactions", "wallet_registrations", "subscriptions", "stripe_events", "tenant_logos"]) {
      expect(tables).toContain(t);
    }
    expect((await sql`select count(*)::int as n from drizzle.__drizzle_migrations`)[0]!.n).toBe(journal.entries.length);
    // RLS quedo habilitado en las tablas con datos de negocio
    const rls = await sql`select tablename from pg_tables where schemaname = 'public' and rowsecurity`;
    expect(rls.length).toBeGreaterThanOrEqual(9);
    await sql.end();

    const second = run({ DATABASE_MIGRATION_URL: dbUrl(name) });
    expect(second.status).toBe(0);
    const sql2 = postgres(dbUrl(name), { max: 1 });
    expect((await sql2`select count(*)::int as n from drizzle.__drizzle_migrations`)[0]!.n).toBe(journal.entries.length);
    await sql2.end();
  });

  it("falla con codigo 1 y mensaje claro si falta la URL o la base no existe", () => {
    const noUrl = run({});
    expect(noUrl.status).toBe(1);
    expect(noUrl.stderr).toContain("Falta DATABASE_MIGRATION_URL");
    const bad = run({ DATABASE_MIGRATION_URL: dbUrl("base_que_no_existe_xyz") });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("La migracion fallo");
  });

  // Cambia la contrasena de app_user, que es un rol del SERVIDOR: solo en un Postgres desechable (CI).
  it.skipIf(!process.env.CI)("APP_DB_PASSWORD habilita el login de app_user, incluso con comillas y simbolos", async () => {
    const name = await newDb();
    const password = `p'a"ss$word;--\\x`;
    const r = run({ DATABASE_MIGRATION_URL: dbUrl(name), APP_DB_PASSWORD: password });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Login de app_user habilitado");
    const u = new URL(dbUrl(name));
    const app = postgres({ host: u.hostname, port: Number(u.port || 5432), database: name, username: "app_user", password, max: 1 });
    expect((await app`select current_user as u`)[0]!.u).toBe("app_user");
    await app.end();
  });
});
