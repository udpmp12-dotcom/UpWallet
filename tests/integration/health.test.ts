import { afterEach, describe, expect, it, vi } from "vitest";

// Lectura fresca: TypeScript daria `undefined` tras el `delete` si se leyera por la referencia anterior
const pgNow = () => (globalThis as unknown as { pg?: { end: () => Promise<void> } }).pg;

const call = async () => {
  // El cliente de DB se cachea en globalThis fuera de produccion; hay que soltarlo para que cada caso use SU DATABASE_URL
  const g = globalThis as unknown as { pg?: { end: () => Promise<void> } };
  const previous = g.pg;
  delete g.pg;
  vi.resetModules();
  const { GET } = await import("@/app/api/health/route");
  const res = await GET();
  const out = { status: res.status, body: await res.json() };
  await pgNow()?.end().catch(() => undefined); // cierra la conexion de este caso y restaura la compartida
  g.pg = previous;
  return out;
};

describe("GET /api/health", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("200 cuando la base responde y la app usa el rol sin privilegios", async () => {
    const r = await call();
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: "ok" });
  });

  it("503 si la app se conecto como superusuario/dueno (saltaria RLS), sin revelar el motivo", async () => {
    vi.stubEnv("DATABASE_URL", process.env.TEST_DB_ADMIN_URL!); // mismo servidor, SIN `role=app_user`
    const r = await call();
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ status: "error" });
    expect(JSON.stringify(r.body)).not.toMatch(/rls|rol|super|owner|postgres/i);
  });

  it("503 si la base no responde", async () => {
    const dead = new URL(process.env.TEST_DB_ADMIN_URL!);
    dead.port = "1"; // nadie escucha ahi
    dead.searchParams.set("connect_timeout", "2");
    vi.stubEnv("DATABASE_URL", dead.toString());
    const r = await call();
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ status: "error" });
  });

  it("no se cachea", async () => {
    vi.resetModules();
    const route = await import("@/app/api/health/route");
    expect(route.dynamic).toBe("force-dynamic");
  });
});
