import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Upstash REST falso: implementa INCR y PEXPIRE ... NX sobre un Map, con expiracion real por reloj.
type Cmd = string[];
function startFakeUpstash() {
  const store = new Map<string, { n: number; exp: number | null }>();
  const seen: { auth: string | undefined; cmds: Cmd[] }[] = [];
  let mode: "ok" | "500" | "garbage" | "hang" = "ok";
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (mode === "hang") return;
      if (mode === "500") return void res.writeHead(500).end();
      if (mode === "garbage") return void res.writeHead(200).end("nope");
      const cmds = JSON.parse(body) as Cmd[];
      seen.push({ auth: req.headers.authorization, cmds });
      const out = cmds.map(([op, key, arg, flag]) => {
        const now = Date.now();
        let e = store.get(key!);
        if (e?.exp && e.exp <= now) {
          store.delete(key!);
          e = undefined;
        }
        if (op === "INCR") {
          e = e ?? { n: 0, exp: null };
          e.n += 1;
          store.set(key!, e);
          return { result: e.n };
        }
        if (op === "PEXPIRE" && e && !(flag === "NX" && e.exp)) {
          e.exp = now + Number(arg);
          return { result: 1 };
        }
        return { result: 0 };
      });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(out));
    });
  });
  return new Promise<{ url: string; seen: typeof seen; store: typeof store; setMode(m: typeof mode): void; close(): Promise<void> }>((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        seen,
        store,
        setMode: (m) => (mode = m),
        close: () => new Promise<void>((r) => (server.closeAllConnections(), server.close(() => r()))),
      }),
    ),
  );
}

/** Una "replica" = una copia fresca del modulo (su propia memoria) apuntando al mismo Redis. */
const replica = async () => {
  vi.resetModules();
  return (await import("@/lib/security/rate-limit")).rateLimit;
};

describe("rateLimit con Upstash", () => {
  let fake: Awaited<ReturnType<typeof startFakeUpstash>>;
  beforeEach(async () => {
    fake = await startFakeUpstash();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", fake.url);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "tok-secreto");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    await fake.close();
  });

  it("el contador es compartido entre replicas (con memoria local se pasaria del limite)", async () => {
    const [a, b, c] = [await replica(), await replica(), await replica()];
    const k = `shared-${Math.random()}`;
    const results = [await a(k, 3, 60_000), await b(k, 3, 60_000), await c(k, 3, 60_000), await a(k, 3, 60_000), await b(k, 3, 60_000)];
    expect(results).toEqual([true, true, true, false, false]);
  });
  it("envia el token y los comandos esperados", async () => {
    const r = await replica();
    await r("k1", 5, 1234);
    expect(fake.seen[0]).toEqual({
      auth: "Bearer tok-secreto",
      cmds: [["INCR", "lc:rl:k1"], ["PEXPIRE", "lc:rl:k1", "1234", "NX"]],
    });
  });
  it("la ventana es fija: los golpes siguientes no la extienden, y al vencer se reinicia", async () => {
    const r = await replica();
    vi.useFakeTimers({ toFake: ["Date"] });
    await r("w", 2, 1000);
    vi.advanceTimersByTime(600);
    await r("w", 2, 1000); // un PEXPIRE NX posterior no debe mover el vencimiento
    vi.advanceTimersByTime(500); // 1100 ms desde el primero
    expect(await r("w", 2, 1000)).toBe(true); // ventana nueva
  });
  it.each(["500", "garbage", "hang"] as const)("si Redis falla (%s) degrada a memoria local y sigue limitando", async (mode) => {
    fake.setMode(mode);
    const r = await replica();
    const k = `fail-${mode}`;
    expect([await r(k, 2, 60_000), await r(k, 2, 60_000), await r(k, 2, 60_000)]).toEqual([true, true, false]);
  });
  it("tras un fallo no vuelve a llamar a Redis durante el enfriamiento, y luego se recupera", async () => {
    fake.setMode("500");
    const r = await replica();
    vi.useFakeTimers({ toFake: ["Date"] });
    await r("c", 5, 60_000);
    fake.setMode("ok");
    await r("c", 5, 60_000);
    expect(fake.seen).toHaveLength(0); // en enfriamiento
    vi.advanceTimersByTime(10_001);
    await r("c", 5, 60_000);
    expect(fake.seen).toHaveLength(1);
  });
});

describe("rateLimit sin Upstash", () => {
  it("no hace ninguna llamada de red", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const spy = vi.spyOn(globalThis, "fetch");
    const r = await replica();
    expect(await r("solo-memoria", 1, 1000)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    vi.unstubAllEnvs();
  });
});
