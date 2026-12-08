import Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/stripe/route";
import { AppError } from "@/lib/errors";
import { startCheckoutAction } from "@/modules/billing/actions";
import { getEntitlements, getSubscription, openPortal, startCheckout } from "@/modules/billing/service";
import { claimCard, countCustomers } from "@/modules/customers/service";
import { createStaffAction, setStaffActiveAction } from "@/modules/staff/actions";
import { createStaff, countActiveStaff, listStaff, setStaffActive } from "@/modules/staff/service";
import { adminSql, makeStaff, makeTenant, makeTenantWithProgram, nextPhone } from "../helpers/db";
import { redirectOf, setClientIp } from "../helpers/request-context";
import { asOwner, asStaff, form } from "../helpers/session";

const SECRET = process.env.STRIPE_WEBHOOK_SECRET!;
const signer = new Stripe("sk_test_helper");
const now = () => Math.floor(Date.now() / 1000);
let n = 0;
const rnd = () => `${Date.now().toString(36)}${n++}`;

type SubOpts = { id?: string; customer: string; tenantId?: string | null; status?: string; cancelAtPeriodEnd?: boolean; periodEnd?: number };
const sub = (o: SubOpts) => ({
  id: o.id ?? `sub_${o.customer}`, object: "subscription", customer: o.customer, status: o.status ?? "active", cancel_at_period_end: o.cancelAtPeriodEnd ?? false,
  metadata: o.tenantId === null ? {} : { tenantId: o.tenantId }, items: { data: [{ current_period_end: o.periodEnd ?? now() + 30 * 86400 }] },
});
const evt = (type: string, created: number, object: unknown, id = `evt_${rnd()}`) => ({ id, object: "event", type, created, data: { object } });

async function send(payload: object, opts: { secret?: string; timestamp?: number; tamper?: boolean; noSig?: boolean } = {}) {
  let body = JSON.stringify(payload);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (!opts.noSig) headers["stripe-signature"] = signer.webhooks.generateTestHeaderString({ payload: body, secret: opts.secret ?? SECRET, timestamp: opts.timestamp });
  if (opts.tamper) body = body.replace("active", "trialing");
  const res = await POST(new Request("http://x/api/webhooks/stripe", { method: "POST", headers, body }));
  const text = await res.text();
  return { status: res.status, outcome: text ? (JSON.parse(text).outcome as string) : null };
}
const status = async (tenantId: string) => (await getSubscription(tenantId))?.status ?? "sin fila";
const plan = async (tenantId: string) => (await getEntitlements(tenantId)).plan;

describe("webhook de Stripe: firma", () => {
  it("rechaza sin cabecera, con otro secreto, con cuerpo alterado y con firma vieja (replay)", async () => {
    const t = await makeTenant();
    const e = evt("customer.subscription.created", now(), sub({ customer: `cus_${rnd()}`, tenantId: t.tenantId }));
    expect((await send(e, { noSig: true })).status).toBe(400);
    expect((await send(e, { secret: "whsec_otro" })).status).toBe(400);
    expect((await send(e, { tamper: true })).status).toBe(400);
    expect((await send(e, { timestamp: now() - 3600 })).status).toBe(400);
    expect(await status(t.tenantId)).toBe("sin fila"); // ninguno cambio nada
    expect((await send(e)).status).toBe(200);
  });
  it("rechaza cuerpos demasiado grandes", async () => {
    const res = await POST(new Request("http://x", { method: "POST", headers: { "stripe-signature": "t=1,v1=x", "content-length": "2000000" }, body: "x" }));
    expect(res.status).toBe(413);
  });
});

describe("webhook de Stripe: ciclo de la suscripcion", () => {
  it("created -> Pro por el webhook, con id y fin de periodo", async () => {
    const t = await makeTenant();
    const cus = `cus_${rnd()}`;
    expect(await plan(t.tenantId)).toBe("free");
    const r = await send(evt("customer.subscription.created", now(), sub({ customer: cus, tenantId: t.tenantId })));
    expect(r).toEqual({ status: 200, outcome: "processed" });
    expect(await plan(t.tenantId)).toBe("pro");
    expect(await getSubscription(t.tenantId)).toMatchObject({ stripeCustomerId: cus, stripeSubscriptionId: `sub_${cus}`, status: "active", cancelAtPeriodEnd: false });
  });
  it("el mismo id de evento reenviado es 'duplicate' aunque el contenido sea otro", async () => {
    const t = await makeTenant();
    const cus = `cus_${rnd()}`;
    const id = `evt_dup_${rnd()}`;
    await send(evt("customer.subscription.created", now(), sub({ customer: cus, tenantId: t.tenantId }), id));
    const again = await send(evt("customer.subscription.created", now() + 500, sub({ customer: cus, tenantId: t.tenantId, status: "canceled" }), id));
    expect(again.outcome).toBe("duplicate");
    expect(await status(t.tenantId)).toBe("active");
  });
  it("un evento mas viejo que llega tarde no pisa el estado", async () => {
    const t = await makeTenant();
    const cus = `cus_${rnd()}`;
    await send(evt("customer.subscription.created", now(), sub({ customer: cus, tenantId: t.tenantId })));
    const late = await send(evt("customer.subscription.updated", now() - 100, sub({ customer: cus, tenantId: t.tenantId, status: "canceled" })));
    expect(late.outcome).toBe("stale");
    expect(await status(t.tenantId)).toBe("active");
  });
  it("transiciones: cancel_at_period_end, past_due (conserva Pro), unpaid (baja), recuperado (sube), deleted (baja)", async () => {
    const t = await makeTenant();
    const cus = `cus_${rnd()}`;
    const o = { customer: cus, tenantId: t.tenantId };
    const base = now();
    await send(evt("customer.subscription.created", base, sub(o)));
    await send(evt("customer.subscription.updated", base + 10, sub({ ...o, cancelAtPeriodEnd: true })));
    expect((await getSubscription(t.tenantId))!.cancelAtPeriodEnd).toBe(true);
    expect(await plan(t.tenantId)).toBe("pro");
    await send(evt("customer.subscription.updated", base + 20, sub({ ...o, status: "past_due" })));
    expect(await plan(t.tenantId)).toBe("pro");
    await send(evt("customer.subscription.updated", base + 30, sub({ ...o, status: "unpaid" })));
    expect(await plan(t.tenantId)).toBe("free");
    await send(evt("customer.subscription.updated", base + 40, sub({ ...o, status: "active" })));
    expect(await plan(t.tenantId)).toBe("pro");
    await send(evt("customer.subscription.deleted", base + 50, sub({ ...o, status: "canceled" })));
    expect(await plan(t.tenantId)).toBe("free");
    expect(await status(t.tenantId)).toBe("canceled");
  });
  it("un 'deleted' tardio de una suscripcion ANTERIOR no quita el Pro de la nueva", async () => {
    const t = await makeTenant();
    const cus = `cus_${rnd()}`;
    const base = now();
    await send(evt("customer.subscription.created", base, sub({ customer: cus, tenantId: t.tenantId, id: "sub_NUEVA" })));
    const r = await send(evt("customer.subscription.deleted", base + 60, sub({ customer: cus, tenantId: t.tenantId, id: "sub_VIEJA", status: "canceled" })));
    expect(r.outcome).toBe("stale");
    expect(await plan(t.tenantId)).toBe("pro");
    expect((await getSubscription(t.tenantId))!.stripeSubscriptionId).toBe("sub_NUEVA");
  });
});

describe("webhook de Stripe: eventos que no se deben aplicar", () => {
  it("customer distinto al del negocio -> ignored", async () => {
    const t = await makeTenant();
    const cus = `cus_${rnd()}`;
    await send(evt("customer.subscription.created", now(), sub({ customer: cus, tenantId: t.tenantId })));
    const r = await send(evt("customer.subscription.updated", now() + 70, sub({ customer: "cus_AJENO", tenantId: t.tenantId, status: "canceled" })));
    expect(r.outcome).toBe("ignored");
    expect(await plan(t.tenantId)).toBe("pro");
  });
  it("sin tenantId, tenantId que no es uuid, o tipo no manejado -> 200 ignored (Stripe no debe reintentar)", async () => {
    const cus = `cus_${rnd()}`;
    expect(await send(evt("customer.subscription.updated", now(), sub({ customer: cus, tenantId: null })))).toEqual({ status: 200, outcome: "ignored" });
    expect(await send(evt("customer.subscription.updated", now(), sub({ customer: cus, tenantId: "no-es-uuid" })))).toEqual({ status: 200, outcome: "ignored" });
    expect(await send(evt("invoice.paid", now(), { id: "in_1" }))).toEqual({ status: 200, outcome: "ignored" });
  });
  it("negocio inexistente (FK) o customer ya ligado a otro negocio (unicidad) -> 200 ignored, no 500", async () => {
    const [a, b] = [await makeTenant(), await makeTenant()];
    const cus = `cus_${rnd()}`;
    await send(evt("customer.subscription.created", now(), sub({ customer: cus, tenantId: a.tenantId })));
    const ghost = await send(evt("customer.subscription.updated", now() + 1, sub({ customer: `cus_${rnd()}`, id: "sub_G", tenantId: "99999999-9999-4999-8999-999999999999" })));
    expect(ghost).toEqual({ status: 200, outcome: "ignored" });
    const stolen = await send(evt("customer.subscription.updated", now() + 2, sub({ customer: cus, id: "sub_S", tenantId: b.tenantId })));
    expect(stolen).toEqual({ status: 200, outcome: "ignored" });
    expect(await plan(b.tenantId)).toBe("free");
    expect(await plan(a.tenantId)).toBe("pro");
  });
  it("un fallo interno responde 500 (para que Stripe reintente) y NO deja el evento registrado", async () => {
    const t = await makeTenant();
    const id = `evt_fallo_${rnd()}`;
    // Rompe la escritura: periodo con una fecha imposible dentro del evento
    const bad = evt("customer.subscription.created", now(), sub({ customer: `cus_${rnd()}`, tenantId: t.tenantId, periodEnd: 1e18 }), id);
    const r = await send(bad);
    expect(r.status).toBe(500);
    expect((await adminSql().unsafe(`select count(*)::int as n from stripe_events where id = $1`, [id]))[0]!.n).toBe(0);
    expect(await status(t.tenantId)).toBe("sin fila");
  });
});

describe("limites del plan Gratis", () => {
  it("50 clientes y el 51 se rechaza con un mensaje que no habla de facturacion", async () => {
    const t = await makeTenantWithProgram();
    for (let i = 0; i < 50; i++) await claimCard(t.tenantId, { name: `C${i}`, phone: nextPhone(), email: undefined, consent: "on" });
    expect(await countCustomers(t.tenantId)).toBe(50);
    const err = await claimCard(t.tenantId, { name: "C51", phone: nextPhone(), email: undefined, consent: "on" }).catch((e) => e);
    expect(err).toMatchObject({ code: "limit_reached", message: "Este negocio no puede registrar clientes nuevos por ahora" });
    expect(await countCustomers(t.tenantId)).toBe(50);
  });
  it("2 empleados activos; el 3ro y reactivar sin lugar se rechazan; desactivar libera un lugar", async () => {
    const t = await makeTenant();
    const a = await makeStaff(t.tenantId, "emp1");
    await makeStaff(t.tenantId, "emp2");
    const code = (p: Promise<unknown>) => p.then(() => "ok", (e: AppError) => e.code);
    expect(await code(createStaff(t.tenantId, { name: "Tres", username: "emp3", pin: "123456" }))).toBe("limit_reached");
    await setStaffActive(t.tenantId, a.staffId, false);
    expect(await countActiveStaff(t.tenantId)).toBe(1);
    expect(await code(createStaff(t.tenantId, { name: "Tres", username: "emp3", pin: "123456" }))).toBe("ok");
    expect(await code(setStaffActive(t.tenantId, a.staffId, true))).toBe("limit_reached");
  });
  it("el owner no cuenta contra el limite de empleados", async () => {
    const t = await makeTenant();
    await makeStaff(t.tenantId, "emp1");
    expect(await countActiveStaff(t.tenantId)).toBe(1);
    expect((await listStaff(t.tenantId)).length).toBe(2); // owner + 1
  });
  it("las acciones del dueno muestran el limite como error de formulario", async () => {
    const t = await makeTenant();
    await makeStaff(t.tenantId, "emp1");
    await makeStaff(t.tenantId, "emp2");
    await asOwner(t);
    expect((await createStaffAction({}, form({ name: "Tres", username: "emp3", pin: "123456" }))).error).toMatch(/limite de empleados/);
    const [e] = await listStaff(t.tenantId).then((l) => l.filter((x) => x.username === "emp1"));
    expect(await setStaffActiveAction(e!.id, false)).toEqual({}); // libera un lugar
    expect(await createStaffAction({}, form({ name: "Tres", username: "emp3", pin: "123456" }))).toEqual({}); // lo ocupa otro
    expect(await setStaffActiveAction(e!.id, true)).toEqual({ error: expect.stringMatching(/limite de empleados/) }); // reactivar ya no cabe
  });
});

describe("limites segun la suscripcion", () => {
  it("Pro: sube los limites; cancelada: se conserva todo y solo se frena lo nuevo", async () => {
    const t = await makeTenantWithProgram();
    for (let i = 0; i < 50; i++) await claimCard(t.tenantId, { name: `C${i}`, phone: nextPhone(), email: undefined, consent: "on" });
    const cus = `cus_${rnd()}`;
    const base = now();
    await send(evt("customer.subscription.created", base, sub({ customer: cus, tenantId: t.tenantId })));
    await expect(claimCard(t.tenantId, { name: "C51", phone: nextPhone(), email: undefined, consent: "on" })).resolves.toBeDefined();
    expect(await countCustomers(t.tenantId)).toBe(51);
    await send(evt("customer.subscription.deleted", base + 5, sub({ customer: cus, tenantId: t.tenantId, status: "canceled" })));
    expect(await countCustomers(t.tenantId)).toBe(51); // nada se borra
    await expect(claimCard(t.tenantId, { name: "C52", phone: nextPhone(), email: undefined, consent: "on" })).rejects.toMatchObject({ code: "limit_reached" });
  });
  it("sin Stripe configurado la facturacion esta desactivada y no hay limites", async () => {
    vi.resetModules();
    for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_PRO"]) vi.stubEnv(k, "");
    const { getEntitlements: ent, billingEnabled } = await import("@/modules/billing/service");
    expect(billingEnabled()).toBe(false);
    expect(await ent("99999999-9999-4999-8999-999999999999")).toMatchObject({ billingEnabled: false, limits: { maxCustomers: null, maxStaff: null } });
    vi.unstubAllEnvs();
  });
  afterEach(() => vi.unstubAllEnvs());
});

// Estas pruebas exigen stripe-mock (simulador oficial de Stripe que valida cada peticion contra la API real).
// Local: docker run -p 12111:12111 stripe/stripe-mock  y  STRIPE_MOCK_URL=http://127.0.0.1:12111
describe.skipIf(!process.env.STRIPE_MOCK_URL)("Checkout y portal (stripe-mock)", () => {
  it("startCheckout crea el cliente una sola vez y devuelve la URL de Checkout", async () => {
    const t = await makeTenant();
    const url1 = await startCheckout(t.tenantId);
    const sub1 = await getSubscription(t.tenantId);
    expect(url1).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(sub1).toMatchObject({ status: "none" });
    await startCheckout(t.tenantId);
    expect((await getSubscription(t.tenantId))!.stripeCustomerId).toBe(sub1!.stripeCustomerId);
    expect(await plan(t.tenantId)).toBe("free"); // volver de Checkout sin webhook NO concede Pro
  });
  it("ya suscrito no se abre otro Checkout; el portal exige haber comprado", async () => {
    const t = await makeTenant();
    await expect(openPortal(t.tenantId)).rejects.toMatchObject({ code: "not_found" });
    await startCheckout(t.tenantId);
    const cus = (await getSubscription(t.tenantId))!.stripeCustomerId;
    await send(evt("customer.subscription.created", now(), sub({ customer: cus, tenantId: t.tenantId })));
    await expect(startCheckout(t.tenantId)).rejects.toMatchObject({ code: "invalid" });
    expect(await openPortal(t.tenantId)).toMatch(/^https:\/\//);
  });
  it("la accion redirige a Stripe; solo el dueno; el limite de frecuencia protege la API", async () => {
    setClientIp("10.7.0.1");
    const t = await makeTenant();
    const s = await makeStaff(t.tenantId, "emp1");
    await asStaff(t.tenantId, s.staffId);
    expect(await redirectOf(() => startCheckoutAction())).toBe("/login");
    await asOwner(t);
    expect(await redirectOf(() => startCheckoutAction())).toMatch(/^https:\/\/checkout\.stripe\.com\//);
  });
});
