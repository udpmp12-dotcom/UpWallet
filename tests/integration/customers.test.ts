import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { claimCardAction, refreshQrAction, reissueCardLinkAction } from "@/modules/customers/actions";
import { claimCard, countCustomers, getCardByToken, listCustomers, rotateCardToken } from "@/modules/customers/service";
import { resolveQr } from "@/modules/customers/service";
import { adminSql, makeCard, makeTenant, makeTenantWithProgram, nextPhone } from "../helpers/db";
import { redirectOf, setClientIp } from "../helpers/request-context";
import { asOwner, asStaff, form, logout } from "../helpers/session";
import { makeStaff } from "../helpers/db";

const input = (over: Record<string, unknown> = {}) => ({ name: "Maria", phone: nextPhone(), email: undefined, consent: "on" as const, ...over });
const code = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { return e instanceof AppError ? e.code : `ERR:${e}`; } };
const tokenFrom = (url: string | null) => url!.split("/card/")[1]!;

describe("claimCard (servicio)", () => {
  it("crea cliente y tarjeta; el telefono queda solo con digitos y hay consentimiento fechado", async () => {
    const t = await makeTenantWithProgram();
    const { token } = await claimCard(t.tenantId, input({ phone: "6145550142" }));
    const [c] = await adminSql().unsafe(`select phone, name, consent_at from customers where tenant_id = $1`, [t.tenantId]);
    expect(c).toMatchObject({ phone: "6145550142", name: "Maria" });
    expect(c!.consent_at).toBeInstanceOf(Date);
    expect(await getCardByToken(t.tenantId, token)).toMatchObject({ customerName: "Maria" });
  });
  it("el token solo existe en la respuesta: en la DB queda su hash", async () => {
    const t = await makeTenantWithProgram();
    const { token } = await claimCard(t.tenantId, input());
    const [r] = await adminSql().unsafe(`select access_token_hash from cards where tenant_id = $1`, [t.tenantId]);
    expect(r!.access_token_hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(r!.access_token_hash).not.toBe(token);
    expect(token.length).toBeGreaterThanOrEqual(40);
  });
  it("un telefono repetido se rechaza con mensaje generico, sin importar el formato", async () => {
    const t = await makeTenantWithProgram();
    await claimCard(t.tenantId, input({ phone: "6145550142" }));
    const err = await claimCard(t.tenantId, input({ phone: "6145550142" })).catch((e) => e);
    expect(err).toMatchObject({ code: "phone_taken", message: "No pudimos crear tu tarjeta. Pide ayuda al personal del negocio" });
    expect(await countCustomers(t.tenantId)).toBe(1);
  });
  it("el mismo telefono puede ser cliente de dos negocios distintos", async () => {
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    const phone = nextPhone();
    expect(await code(claimCard(a.tenantId, input({ phone })))).toBe("ok");
    expect(await code(claimCard(b.tenantId, input({ phone })))).toBe("ok");
  });
  it("sin programa activo no hay tarjeta", async () => {
    const t = await makeTenant();
    expect(await code(claimCard(t.tenantId, input()))).toBe("no_program");
  });
  it("el listado y el conteo son solo del negocio", async () => {
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    await makeCard(a.tenantId, "De A");
    await makeCard(b.tenantId, "De B");
    expect((await listCustomers(a.tenantId)).map((c) => c.name)).toEqual(["De A"]);
    expect(await countCustomers(b.tenantId)).toBe(1);
  });
});

describe("enlace de la tarjeta", () => {
  it("un token incorrecto no encuentra nada, ni en el negocio equivocado", async () => {
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    const { token } = await makeCard(a.tenantId);
    expect(await getCardByToken(a.tenantId, "token-falso")).toBeNull();
    expect(await getCardByToken(b.tenantId, token)).toBeNull();
  });
  it("rotateCardToken invalida el enlace anterior y activa el nuevo", async () => {
    const t = await makeTenantWithProgram();
    const { token, cardId } = await makeCard(t.tenantId);
    const { token: nuevo } = await rotateCardToken(t.tenantId, cardId);
    expect(nuevo).not.toBe(token);
    expect(await getCardByToken(t.tenantId, token)).toBeNull();
    expect(await getCardByToken(t.tenantId, nuevo)).toMatchObject({ cardId });
  });
  it("rotateCardToken no actua sobre tarjetas de otro negocio", async () => {
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    const { token, cardId } = await makeCard(a.tenantId);
    expect(await code(rotateCardToken(b.tenantId, cardId))).toBe("not_found");
    expect(await getCardByToken(a.tenantId, token)).not.toBeNull();
  });
  it("resolveQr toma el negocio de la sesion: un QR valido de otro negocio no resuelve", async () => {
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    const { cardId } = await makeCard(a.tenantId);
    const { issueCardQr } = await import("@/modules/customers/service");
    const qr = issueCardQr(a.tenantId, cardId);
    expect(resolveQr(a.tenantId, qr)).toBe(cardId);
    expect(resolveQr(b.tenantId, qr)).toBeNull();
  });
});

describe("claimCardAction (alta publica)", () => {
  it("crea la tarjeta y redirige a ella", async () => {
    setClientIp("10.2.0.1");
    const t = await makeTenantWithProgram();
    const to = await redirectOf(() => claimCardAction(t.slug, {}, form({ name: "Maria", phone: "(614) 555-0199", consent: "on" })));
    expect(to).toMatch(new RegExp(`^/c/${t.slug}/card/`));
    expect(await getCardByToken(t.tenantId, tokenFrom(to))).toMatchObject({ customerName: "Maria" });
  });
  it("exige consentimiento aunque el navegador no lo valide, y no crea nada", async () => {
    setClientIp("10.2.0.2");
    const t = await makeTenantWithProgram();
    const r = await claimCardAction(t.slug, {}, form({ name: "Maria", phone: "6145550100" }));
    expect(r.error).toBe("Debes aceptar para crear tu tarjeta");
    expect(await countCustomers(t.tenantId)).toBe(0);
  });
  it("negocio inexistente o slug invalido: mismo error, sin consultar nada mas", async () => {
    setClientIp("10.2.0.3");
    expect((await claimCardAction("no-existe-x", {}, form({ name: "Maria", phone: "6145550100", consent: "on" }))).error).toBe("Negocio no encontrado");
    expect((await claimCardAction("../etc", {}, form({ name: "Maria", phone: "6145550100", consent: "on" }))).error).toBe("Negocio no encontrado");
  });
  it("el tenant sale del slug: un tenantId en el formulario se ignora", async () => {
    setClientIp("10.2.0.4");
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    await redirectOf(() => claimCardAction(a.slug, {}, form({ name: "Maria", phone: "6145550111", consent: "on", tenantId: b.tenantId })));
    expect(await countCustomers(a.tenantId)).toBe(1);
    expect(await countCustomers(b.tenantId)).toBe(0);
  });
  it("limita las altas a 10 por hora por IP", async () => {
    setClientIp("10.2.0.5");
    const t = await makeTenantWithProgram();
    for (let i = 0; i < 10; i++) await redirectOf(() => claimCardAction(t.slug, {}, form({ name: "Cliente", phone: nextPhone(), consent: "on" })));
    expect((await claimCardAction(t.slug, {}, form({ name: "Cliente", phone: nextPhone(), consent: "on" }))).error).toBe("Demasiados intentos. Intenta mas tarde");
    setClientIp("10.2.0.6"); // otra IP no esta limitada
    expect(await redirectOf(() => claimCardAction(t.slug, {}, form({ name: "Cliente", phone: nextPhone(), consent: "on" })))).not.toBeNull();
  });
});

describe("refreshQrAction (QR que se renueva)", () => {
  it("con el token del cliente devuelve un QR que el negocio puede resolver", async () => {
    setClientIp("10.3.0.1");
    const t = await makeTenantWithProgram();
    const { token, cardId } = await makeCard(t.tenantId);
    const r = await refreshQrAction(t.slug, token);
    expect(r).toHaveProperty("payload");
    expect(resolveQr(t.tenantId, (r as { payload: string }).payload)).toBe(cardId);
  });
  it("token falso, de otro negocio o con longitud absurda: error sin pistas", async () => {
    setClientIp("10.3.0.2");
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    const { token } = await makeCard(a.tenantId);
    expect(await refreshQrAction(a.slug, "x".repeat(43))).toEqual({ error: "invalid" });
    expect(await refreshQrAction(b.slug, token)).toEqual({ error: "invalid" });
    expect(await refreshQrAction(a.slug, "x")).toEqual({ error: "invalid" });
    expect(await refreshQrAction("no-existe-x", token)).toEqual({ error: "invalid" });
  });
});

describe("reissueCardLinkAction (enlace perdido)", () => {
  it("el personal reemite: el enlace viejo muere y el nuevo funciona", async () => {
    setClientIp("10.4.0.1");
    const t = await makeTenantWithProgram();
    const { token, cardId } = await makeCard(t.tenantId);
    const s = await makeStaff(t.tenantId);
    await asStaff(t.tenantId, s.staffId);
    const r = await reissueCardLinkAction(cardId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.url).toMatch(new RegExp(`^https://app\\.test\\.example/c/${t.slug}/card/.{40,}$`));
    expect(await getCardByToken(t.tenantId, token)).toBeNull();
    expect(await getCardByToken(t.tenantId, tokenFrom(r.url))).toMatchObject({ cardId });
  });
  it("tambien el dueno; sin sesion se redirige", async () => {
    setClientIp("10.4.0.2");
    const t = await makeTenantWithProgram();
    const { cardId } = await makeCard(t.tenantId);
    await asOwner(t);
    expect((await reissueCardLinkAction(cardId)).ok).toBe(true);
    logout();
    expect(await redirectOf(() => reissueCardLinkAction(cardId))).toBe("/login");
  });
  it("no se puede reemitir la tarjeta de otro negocio ni con ids invalidos", async () => {
    setClientIp("10.4.0.3");
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    const { token, cardId } = await makeCard(a.tenantId);
    await asOwner(b);
    expect(await reissueCardLinkAction(cardId)).toEqual({ ok: false, error: "Tarjeta no encontrada" });
    expect(await reissueCardLinkAction("no-es-uuid")).toEqual({ ok: false, error: "Solicitud invalida" });
    expect(await getCardByToken(a.tenantId, token)).not.toBeNull();
  });
  it("limita a 20 reemisiones por hora por empleado", async () => {
    setClientIp("10.4.0.4");
    const t = await makeTenantWithProgram();
    const { cardId } = await makeCard(t.tenantId);
    await asOwner(t);
    for (let i = 0; i < 20; i++) expect((await reissueCardLinkAction(cardId)).ok).toBe(true);
    expect(await reissueCardLinkAction(cardId)).toEqual({ ok: false, error: "Demasiados enlaces reemitidos. Intenta mas tarde" });
  });
});
