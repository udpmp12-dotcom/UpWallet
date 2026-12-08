import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { walletAuthToken } from "@/lib/security/qr-signing";
import { env } from "@/lib/env";
import { rotateCardToken } from "@/modules/customers/service";
import { addStamp } from "@/modules/transactions/service";
import { getBrand, saveLogo, setBrandColor, setLogoScale } from "@/modules/tenants/service";
import { updateProgram } from "@/modules/programs/service";
import { refreshBrandInWallets, refreshPasses, walletAvailability } from "@/modules/wallet/service";
import { adminSql, makeCard, makeStaff, makeTenantWithProgram } from "../helpers/db";
import { startFakeApns } from "../helpers/fake-apns";
import { setClientIp } from "../helpers/request-context";
import { readZip } from "../helpers/zip";

const PT = "pass.test.loyalty";
const params = <T>(p: T) => ({ params: Promise.resolve(p) });
const json = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function routes() {
  const [reg, list, pass, log, dl] = await Promise.all([
    import("@/app/api/wallet/apple/v1/devices/[deviceId]/registrations/[passTypeId]/[serial]/route"),
    import("@/app/api/wallet/apple/v1/devices/[deviceId]/registrations/[passTypeId]/route"),
    import("@/app/api/wallet/apple/v1/passes/[passTypeId]/[serial]/route"),
    import("@/app/api/wallet/apple/v1/log/route"),
    import("@/app/api/wallet/pass/apple/[tenantSlug]/[token]/route"),
  ]);
  return { reg, list, pass, log, dl };
}

async function scene() {
  const t = await makeTenantWithProgram({ required: 5, cooldown: 0 });
  const staff = await makeStaff(t.tenantId);
  const card = await makeCard(t.tenantId, "Maria");
  const auth = `ApplePass ${walletAuthToken(env.QR_SIGNING_SECRET, card.cardId)}`;
  return { ...t, ...staff, ...card, auth };
}
const regs = (cardId: string) => adminSql().unsafe(`select device_id, push_token from wallet_registrations where card_id = $1 order by device_id`, [cardId]);

describe("disponibilidad", () => {
  it("con credenciales completas se ofrecen ambos botones", () => {
    expect(walletAvailability()).toEqual({ google: true, apple: true });
  });
});

describe("descarga del .pkpass por el cliente", () => {
  it("con el token del enlace entrega un pkpass cuyo serial es la tarjeta", async () => {
    setClientIp("10.5.0.1");
    const s = await scene();
    const { dl } = await routes();
    const res = await dl.GET(new Request("http://x"), params({ tenantSlug: s.slug, token: s.token }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/vnd.apple.pkpass");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const files = readZip(Buffer.from(await res.arrayBuffer()));
    const pass = JSON.parse(files["pass.json"]!.toString());
    expect(pass.serialNumber).toBe(s.cardId);
    expect(pass.authenticationToken).toBe(walletAuthToken(env.QR_SIGNING_SECRET, s.cardId));
    expect(pass.webServiceURL).toBe("https://app.test.example/api/wallet/apple");
  });
  it("token falso, slug falso, token de otro negocio o enlace reemitido: 404", async () => {
    setClientIp("10.5.0.2");
    const [a, b] = [await scene(), await scene()];
    const { dl } = await routes();
    const get = (slug: string, token: string) => dl.GET(new Request("http://x"), params({ tenantSlug: slug, token })).then((r) => r.status);
    expect(await get(a.slug, "x".repeat(43))).toBe(404);
    expect(await get("no-existe-x", a.token)).toBe(404);
    expect(await get(b.slug, a.token)).toBe(404);
    expect(await get(a.slug, "corto")).toBe(404);
    expect(await get(a.slug, a.token)).toBe(200);
    await rotateCardToken(a.tenantId, a.cardId);
    expect(await get(a.slug, a.token)).toBe(404);
  });
});

describe("web service de Apple", () => {
  it("registro: exige el token HMAC de ESA tarjeta", async () => {
    setClientIp("10.5.1.1");
    const [a, b] = [await scene(), await scene()];
    const { reg } = await routes();
    const post = (s: { cardId: string }, auth: string | null, pt = PT, body: unknown = { pushToken: "abcdef0123456789abcdef" }) =>
      reg.POST(new Request("http://x", { ...json(body), headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) } }), params({ deviceId: "device-12345678", passTypeId: pt, serial: s.cardId })).then((r) => r.status);
    expect(await post(a, null)).toBe(401);
    expect(await post(a, "ApplePass mal")).toBe(401);
    expect(await post(a, a.auth.replace("ApplePass ", ""))).toBe(401); // sin el prefijo
    expect(await post(a, b.auth)).toBe(401); // token de otra tarjeta
    expect(await post(a, a.auth, "pass.otro")).toBe(401);
    expect(await post({ cardId: "no-uuid" }, a.auth)).toBe(401);
    expect(await post(a, a.auth, PT, { pushToken: "<script>" })).toBe(400);
    expect(await post(a, a.auth, PT, "no es json")).toBe(400);
    expect((await regs(a.cardId)).length).toBe(0);
    expect(await post(a, a.auth)).toBe(201);
  });
  it("el registro repetido actualiza el token sin duplicar y desregistrar lo borra", async () => {
    setClientIp("10.5.1.2");
    const s = await scene();
    const { reg } = await routes();
    const call = (m: "POST" | "DELETE", token?: string) =>
      reg[m](new Request("http://x", { ...(m === "POST" ? json({ pushToken: token }) : { method: "DELETE" }), headers: { "content-type": "application/json", authorization: s.auth } }), params({ deviceId: "device-12345678", passTypeId: PT, serial: s.cardId })).then((r) => r.status);
    await call("POST", "aaaaaaaaaaaaaaaaaaaa");
    await call("POST", "bbbbbbbbbbbbbbbbbbbb");
    expect(await regs(s.cardId)).toEqual([{ device_id: "device-12345678", push_token: "bbbbbbbbbbbbbbbbbbbb" }]);
    expect(await call("DELETE")).toBe(200);
    expect((await regs(s.cardId)).length).toBe(0);
  });
  it("lista de pases cambiados: 200 con etiqueta, 204 si no hay cambios, 200 de nuevo tras un sello", async () => {
    setClientIp("10.5.1.3");
    const s = await scene();
    const { reg, list } = await routes();
    await reg.POST(new Request("http://x", { ...json({ pushToken: "abcdef0123456789abcdef" }), headers: { "content-type": "application/json", authorization: s.auth } }), params({ deviceId: "device-listado1", passTypeId: PT, serial: s.cardId }));
    const get = (since?: string) => list.GET(new Request(`http://x/?${since ? `passesUpdatedSince=${encodeURIComponent(since)}` : ""}`), params({ deviceId: "device-listado1", passTypeId: PT }));

    const first = await get();
    expect(first.status).toBe(200);
    const { serialNumbers, lastUpdated } = (await first.json()) as { serialNumbers: string[]; lastUpdated: string };
    expect(serialNumbers).toEqual([s.cardId]);
    expect((await get(lastUpdated)).status).toBe(204);

    await new Promise((r) => setTimeout(r, 15));
    await addStamp(s.tenantId, s.staffId, s.cardId, crypto.randomUUID());
    const after = await get(lastUpdated);
    expect(after.status).toBe(200);
    expect(((await after.json()) as { lastUpdated: string }).lastUpdated > lastUpdated).toBe(true);
  });
  it("un cambio de diseno (titular, color o logo) tambien hace que el iPhone descargue el pase de nuevo, sin movimientos", async () => {
    setClientIp("10.5.1.9");
    const s = await scene();
    const { reg, list, pass } = await routes();
    await reg.POST(new Request("http://x", { ...json({ pushToken: "abcdef0123456789abcdef" }), headers: { "content-type": "application/json", authorization: s.auth } }), params({ deviceId: "device-diseno01", passTypeId: PT, serial: s.cardId }));
    const get = (since?: string) => list.GET(new Request(`http://x/?${since ? `passesUpdatedSince=${encodeURIComponent(since)}` : ""}`), params({ deviceId: "device-diseno01", passTypeId: PT }));
    const tag = async () => ((await (await get()).json()) as { lastUpdated: string }).lastUpdated;
    const base = await tag();
    expect((await get(base)).status).toBe(204);

    // titular y pie (cambio de reglas/textos de la tarjeta)
    await new Promise((r) => setTimeout(r, 15));
    await updateProgram(s.tenantId, s.programId, { name: "Tarjeta", rewardName: "Premio", cooldownMinutes: 0, headline: "Nuevo titular" }, { requiredLocked: true });
    const afterText = await get(base);
    expect(afterText.status).toBe(200);
    const t1 = ((await afterText.json()) as { lastUpdated: string }).lastUpdated;
    expect(t1 > base).toBe(true);
    expect((await get(t1)).status).toBe(204);

    // color de marca: solo cuenta si cambia de verdad
    await new Promise((r) => setTimeout(r, 15));
    await setBrandColor(s.tenantId, "#102030");
    const afterColor = await get(t1);
    expect(afterColor.status).toBe(200);
    const t2 = ((await afterColor.json()) as { lastUpdated: string }).lastUpdated;
    await new Promise((r) => setTimeout(r, 15));
    await setBrandColor(s.tenantId, "#102030"); // el mismo color: nada que actualizar
    expect((await get(t2)).status).toBe(204);

    // tamano del logo: igual que el color, solo si cambia de verdad
    await new Promise((r) => setTimeout(r, 15));
    await setLogoScale(s.tenantId, 70);
    const afterScale = await get(t2);
    expect(afterScale.status).toBe(200);
    const t2b = ((await afterScale.json()) as { lastUpdated: string }).lastUpdated;
    await new Promise((r) => setTimeout(r, 15));
    await setLogoScale(s.tenantId, 70);
    expect((await get(t2b)).status).toBe(204);

    // logo
    await new Promise((r) => setTimeout(r, 15));
    const sharp = (await import("sharp")).default;
    await saveLogo(s.tenantId, await sharp({ create: { width: 128, height: 128, channels: 3, background: "#ff0000" } }).png().toBuffer());
    expect((await get(t2)).status).toBe(200);

    // la descarga reporta la misma fecha (si no, el iPhone y el servidor discreparian)
    const res = await pass.GET(new Request("http://x", { headers: { authorization: s.auth } }), params({ passTypeId: PT, serial: s.cardId }));
    expect(res.status).toBe(200);
    const latest = await tag();
    expect(new Date(res.headers.get("last-modified")!).getTime()).toBe(Math.floor(new Date(latest).getTime() / 1000) * 1000);
  });
  it("dispositivo desconocido, passTypeId ajeno, fecha invalida o id raro", async () => {
    setClientIp("10.5.1.4");
    const { list } = await routes();
    const st = (device: string, pt = PT, q = "") => list.GET(new Request(`http://x/${q}`), params({ deviceId: device, passTypeId: pt })).then((r) => r.status);
    expect(await st("dispositivo-desconocido")).toBe(204);
    expect(await st("dispositivo-desconocido", "pass.otro")).toBe(404);
    expect(await st("dispositivo-desconocido", PT, "?passesUpdatedSince=basura")).toBe(400);
    expect(await st("x")).toBe(400);
  });
  it("descarga del pase: exige token, soporta If-Modified-Since y refleja el saldo nuevo", async () => {
    setClientIp("10.5.1.5");
    const s = await scene();
    const { pass } = await routes();
    const get = (headers: Record<string, string> = {}) => pass.GET(new Request("http://x", { headers }), params({ passTypeId: PT, serial: s.cardId }));
    expect((await get()).status).toBe(401);
    expect((await get({ authorization: "ApplePass mal" })).status).toBe(401);
    const ok = await get({ authorization: s.auth });
    expect(ok.status).toBe(200);
    const lm = ok.headers.get("last-modified")!;
    expect((await get({ authorization: s.auth, "if-modified-since": lm })).status).toBe(304);

    await new Promise((r) => setTimeout(r, 1100));
    await addStamp(s.tenantId, s.staffId, s.cardId, crypto.randomUUID());
    const updated = await get({ authorization: s.auth, "if-modified-since": lm });
    expect(updated.status).toBe(200);
    const header = JSON.parse(readZip(Buffer.from(await updated.arrayBuffer()))["pass.json"]!.toString()).storeCard.headerFields[0];
    expect(header.value).toBe("1/5");
  });
  it("el log del dispositivo se valida y limita", async () => {
    setClientIp("10.5.1.6");
    const { log } = await routes();
    const post = (body: unknown) => log.POST(new Request("http://x", json(body))).then((r) => r.status);
    expect(await post({ logs: ["error de prueba"] })).toBe(200);
    expect(await post({ logs: "no es lista" })).toBe(400);
    expect(await post({ logs: Array(21).fill("x") })).toBe(400);
    expect(await post({ logs: ["x".repeat(501)] })).toBe(400);
  });
});

describe("actualizacion de pases tras un movimiento (APNs + Google)", () => {
  let apns: Awaited<ReturnType<typeof startFakeApns>>;
  let googleCalls: { url: string; method?: string; body?: string }[];
  const stubFetch = (patchStatus = 200) =>
    vi.stubGlobal("fetch", async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      if (url.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      googleCalls.push({ url, method: init?.method, body: String(init?.body) });
      return new Response("{}", { status: patchStatus });
    });

  beforeEach(async () => {
    googleCalls = [];
    apns = await startFakeApns();
    stubFetch();
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await apns.close();
  });

  const addDevices = async (s: { cardId: string; auth: string }, devices: [string, string][]) => {
    const { reg } = await routes();
    for (const [id, token] of devices) {
      await reg.POST(new Request("http://x", { ...json({ pushToken: token }), headers: { "content-type": "application/json", authorization: s.auth } }), params({ deviceId: id, passTypeId: PT, serial: s.cardId }));
    }
  };

  it("empuja a cada dispositivo con el certificado y topic correctos, y olvida los tokens vencidos (410)", async () => {
    setClientIp("10.6.0.1");
    const s = await scene();
    await addDevices(s, [["device-vivo-1234", "abcdef0123456789abcdef"], ["device-muerto-123", "deadbeef0123456789deadbeef"]]);
    await addStamp(s.tenantId, s.staffId, s.cardId, crypto.randomUUID());
    await refreshPasses(s.tenantId, s.cardId);

    expect(apns.requests.map((r) => r.path).sort()).toEqual(["/3/device/abcdef0123456789abcdef", "/3/device/deadbeef0123456789deadbeef"]);
    for (const r of apns.requests) expect(r).toMatchObject({ method: "POST", topic: PT, body: "{}", clientCN: "Pass Type ID: pass.test.loyalty" });
    expect((await regs(s.cardId)).map((r) => r.device_id)).toEqual(["device-vivo-1234"]);
  });

  it("Google recibe el saldo nuevo del objeto de ESA tarjeta", async () => {
    setClientIp("10.6.0.2");
    const s = await scene();
    await addStamp(s.tenantId, s.staffId, s.cardId, crypto.randomUUID());
    await addStamp(s.tenantId, s.staffId, s.cardId, crypto.randomUUID());
    await refreshPasses(s.tenantId, s.cardId);
    const patch = googleCalls.find((c) => c.url.includes("/loyaltyObject/"))!;
    expect(patch.method).toBe("PATCH");
    expect(decodeURIComponent(patch.url)).toContain(`.c_${s.cardId}`);
    expect(JSON.parse(patch.body!).loyaltyPoints.balance.string).toBe("2/5");
  });

  it("un fallo de Google no impide avisar a Apple ni lanza (el movimiento ya esta registrado)", async () => {
    stubFetch(500);
    setClientIp("10.6.0.3");
    const s = await scene();
    await addDevices(s, [["device-vivo-1234", "abcdef0123456789abcdef"]]);
    await addStamp(s.tenantId, s.staffId, s.cardId, crypto.randomUUID());
    await expect(refreshPasses(s.tenantId, s.cardId)).resolves.toBeUndefined();
    expect(apns.requests).toHaveLength(1);
  });

  it("sin dispositivos registrados no se contacta a APNs", async () => {
    setClientIp("10.6.0.4");
    const s = await scene();
    await refreshPasses(s.tenantId, s.cardId);
    expect(apns.requests).toHaveLength(0);
  });

  it("un cambio de marca actualiza la clase de Google de cada programa y avisa a los iPhones del negocio", async () => {
    setClientIp("10.6.0.5");
    const s = await scene();
    await adminSql().unsafe(`update tenants set brand_color = '#336699' where id = $1`, [s.tenantId]);
    await addDevices(s, [["device-vivo-1234", "abcdef0123456789abcdef"]]);
    await refreshBrandInWallets(s.tenantId);
    const cls = googleCalls.find((c) => c.url.includes("/loyaltyClass/"))!;
    expect(decodeURIComponent(cls.url)).toContain(`.p_${s.programId}`);
    const body = JSON.parse(cls.body!);
    expect(body.hexBackgroundColor).toBe("#336699");
    expect(body.programLogo.sourceUri.uri).toBe(`https://app.test.example/api/brand/${s.slug}/logo?v=${(await getBrand(s.tenantId)).color.slice(1)}`);
    expect(apns.requests).toHaveLength(1);
  });
});
