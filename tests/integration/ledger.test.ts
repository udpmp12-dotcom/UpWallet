import { describe, expect, it } from "vitest";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { signQr } from "@/lib/security/qr-signing";
import { issueCardQr, issueWalletCode } from "@/modules/customers/service";
import { createProgram } from "@/modules/programs/service";
import { lookupByPhoneAction, lookupByQrAction, redeemAction, stampAction } from "@/modules/transactions/actions";
import { addStamp, getBalance, getCardSummary, getLastMovementAt, programHasMovements, redeemReward } from "@/modules/transactions/service";
import { adminSql, makeCard, makeStaff, makeTenant, makeTenantWithProgram } from "../helpers/db";
import { ctx, flushAfter, redirectOf, setClientIp } from "../helpers/request-context";
import { asOwner, asStaff, logout } from "../helpers/session";

const key = () => crypto.randomUUID();
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof AppError ? e.code : `ERR:${String(e).slice(0, 80)}`;
  }
};
async function setup(opts: { required?: number; cooldown?: number } = {}) {
  const t = await makeTenantWithProgram({ required: opts.required ?? 5, cooldown: opts.cooldown ?? 0 });
  const staff = await makeStaff(t.tenantId);
  const card = await makeCard(t.tenantId, "Maria");
  return { ...t, staffId: staff.staffId, ...card };
}

describe("sellos y canje", () => {
  it("cada sello suma 1 y el saldo se deriva del ledger", async () => {
    const s = await setup();
    const r1 = await addStamp(s.tenantId, s.staffId, s.cardId, key());
    expect(r1).toMatchObject({ balance: 1, required: 5, rewardReady: false, customerName: "Maria", rewardName: "Premio" });
    await addStamp(s.tenantId, s.staffId, s.cardId, key());
    expect(await getBalance(s.tenantId, s.cardId)).toBe(2);
    // un ajuste insertado por fuera cambia el saldo: no hay un contador que pueda desincronizarse
    await adminSql().unsafe(`insert into transactions(tenant_id, card_id, staff_id, type, amount, idempotency_key) values ($1,$2,$3,'adjust',2,$4)`, [s.tenantId, s.cardId, s.staffId, `adj-${Date.now()}`]);
    expect(await getBalance(s.tenantId, s.cardId)).toBe(4);
  });

  it("al completar los sellos hay premio, no se puede seguir sellando y el canje deja el saldo en 0", async () => {
    const s = await setup();
    for (let i = 0; i < 5; i++) await addStamp(s.tenantId, s.staffId, s.cardId, key());
    expect((await getCardSummary(s.tenantId, s.cardId)).rewardReady).toBe(true);
    expect(await code(addStamp(s.tenantId, s.staffId, s.cardId, key()))).toBe("reward_ready");
    const r = await redeemReward(s.tenantId, s.staffId, s.cardId, key());
    expect(r).toMatchObject({ balance: 0, rewardReady: false });
    expect(await code(redeemReward(s.tenantId, s.staffId, s.cardId, key()))).toBe("no_reward");
    expect(await code(addStamp(s.tenantId, s.staffId, s.cardId, key()))).toBe("ok");
  });

  it("no se puede canjear sin sellos suficientes", async () => {
    const s = await setup();
    await addStamp(s.tenantId, s.staffId, s.cardId, key());
    expect(await code(redeemReward(s.tenantId, s.staffId, s.cardId, key()))).toBe("no_reward");
  });

  it("cooldown: bloquea un segundo sello inmediato y lo permite al pasar el tiempo", async () => {
    const t = await makeTenant();
    await createProgram(t.tenantId, { name: "Con cooldown", stampsRequired: 5, rewardName: "Premio", cooldownMinutes: 5 });
    const { staffId } = await makeStaff(t.tenantId);
    const { cardId } = await makeCard(t.tenantId);
    await addStamp(t.tenantId, staffId, cardId, key());
    const err = await addStamp(t.tenantId, staffId, cardId, key()).catch((e) => e);
    expect(err).toMatchObject({ code: "cooldown" });
    expect(err.message).toMatch(/\d+ min/);
    expect(await getBalance(t.tenantId, cardId)).toBe(1);
    await adminSql().unsafe(`update transactions set created_at = now() - interval '6 minutes' where card_id = $1`, [cardId]);
    expect(await code(addStamp(t.tenantId, staffId, cardId, key()))).toBe("ok");
  });

  it("cada movimiento guarda quien lo registro", async () => {
    const s = await setup();
    await addStamp(s.tenantId, s.staffId, s.cardId, key());
    const [r] = await adminSql().unsafe(`select staff_id, type, amount from transactions where card_id = $1`, [s.cardId]);
    expect(r).toMatchObject({ staff_id: s.staffId, type: "stamp", amount: 1 });
  });

  it("un negocio no puede sellar la tarjeta de otro", async () => {
    const [a, b] = [await setup(), await setup()];
    expect(await code(addStamp(b.tenantId, b.staffId, a.cardId, key()))).toBe("not_found");
    expect(await getBalance(a.tenantId, a.cardId)).toBe(0);
  });

  it("getLastMovementAt y programHasMovements", async () => {
    const s = await setup();
    expect(await getLastMovementAt(s.tenantId, s.cardId)).toBeNull();
    expect(await programHasMovements(s.tenantId, s.programId)).toBe(false);
    await addStamp(s.tenantId, s.staffId, s.cardId, key());
    expect((await getLastMovementAt(s.tenantId, s.cardId))!.getTime()).toBeGreaterThan(Date.now() - 10_000);
    expect(await programHasMovements(s.tenantId, s.programId)).toBe(true);
  });
});

describe("concurrencia", () => {
  it("20 sellos simultaneos nunca pasan del total (el lock por tarjeta funciona)", async () => {
    const s = await setup({ required: 8 });
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => addStamp(s.tenantId, s.staffId, s.cardId, key())));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected").map((r) => (r.reason as AppError).code);
    expect(ok).toBe(8);
    expect(rejected.every((c) => c === "reward_ready")).toBe(true);
    expect(await getBalance(s.tenantId, s.cardId)).toBe(8);
  });

  it("5 canjes simultaneos: solo uno prospera", async () => {
    const s = await setup();
    for (let i = 0; i < 5; i++) await addStamp(s.tenantId, s.staffId, s.cardId, key());
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => redeemReward(s.tenantId, s.staffId, s.cardId, key())));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await getBalance(s.tenantId, s.cardId)).toBe(0);
  });
});

describe("idempotencia", () => {
  it("la misma clave repetida (en serie o en paralelo) suma una sola vez y nunca falla", async () => {
    const s = await setup();
    const k = key();
    await addStamp(s.tenantId, s.staffId, s.cardId, k);
    await addStamp(s.tenantId, s.staffId, s.cardId, k);
    await addStamp(s.tenantId, s.staffId, s.cardId, k);
    expect(await getBalance(s.tenantId, s.cardId)).toBe(1);
    const par = await Promise.allSettled(Array.from({ length: 6 }, () => addStamp(s.tenantId, s.staffId, s.cardId, k)));
    expect(par.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await getBalance(s.tenantId, s.cardId)).toBe(1);
  });
  it("reusar una clave en OTRA tarjeta se rechaza", async () => {
    const s = await setup();
    const other = await makeCard(s.tenantId, "Otro");
    const k = key();
    await addStamp(s.tenantId, s.staffId, s.cardId, k);
    expect(await code(addStamp(s.tenantId, s.staffId, other.cardId, k))).toBe("invalid");
    expect(await getBalance(s.tenantId, other.cardId)).toBe(0);
  });
});

describe("acciones del scanner", () => {
  async function scene() {
    const s = await setup();
    await asStaff(s.tenantId, s.staffId);
    setClientIp("10.1.0.1");
    return s;
  }

  it("QR rotativo valido: devuelve la tarjeta", async () => {
    const s = await scene();
    const r = await lookupByQrAction(issueCardQr(s.tenantId, s.cardId));
    expect(r).toMatchObject({ ok: true, card: { cardId: s.cardId, customerName: "Maria", balance: 0 } });
  });
  it("codigo estatico del pase de Wallet tambien resuelve", async () => {
    const s = await scene();
    expect(await lookupByQrAction(issueWalletCode(s.tenantId, s.cardId))).toMatchObject({ ok: true, card: { cardId: s.cardId } });
  });
  it("QR vencido, alterado, de otro negocio o basura: el MISMO error generico", async () => {
    const s = await scene();
    const other = await setup();
    const msgs = new Set<string>();
    for (const bad of [
      signQr(env.QR_SIGNING_SECRET, s.tenantId, s.cardId, Date.now() - 200_000), // vencido
      issueCardQr(s.tenantId, s.cardId).replace(/.$/, "x"), // firma alterada
      issueCardQr(other.tenantId, other.cardId), // valido, pero de otro negocio
      "LC1.basura", "", "x".repeat(400),
    ]) {
      const r = await lookupByQrAction(bad);
      expect(r.ok).toBe(false);
      if (!r.ok) msgs.add(r.error);
    }
    expect([...msgs]).toEqual(["QR invalido o vencido. Pide al cliente que lo actualice"]);
  });
  it("busqueda por telefono: acepta formatos, no revela datos si no existe", async () => {
    const s = await scene();
    const phone = (await adminSql().unsafe(`select phone from customers where tenant_id = $1`, [s.tenantId]))[0]!.phone as string;
    const pretty = `(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}`;
    expect(await lookupByPhoneAction(pretty)).toMatchObject({ ok: true, card: { cardId: s.cardId } });
    expect(await lookupByPhoneAction("5559999999")).toEqual({ ok: false, error: "No hay tarjeta con ese telefono" });
    expect(await lookupByPhoneAction("123")).toEqual({ ok: false, error: "Telefono invalido" });
  });
  it("busqueda por telefono no encuentra clientes de otro negocio", async () => {
    const s = await scene();
    const other = await setup();
    const phone = (await adminSql().unsafe(`select phone from customers where tenant_id = $1`, [other.tenantId]))[0]!.phone as string;
    expect(await lookupByPhoneAction(phone)).toEqual({ ok: false, error: "No hay tarjeta con ese telefono" });
    void s;
  });
  it("sellar y canjear desde el scanner; el dueno tambien puede", async () => {
    const s = await scene();
    for (let i = 0; i < 5; i++) expect(await stampAction(s.cardId, key())).toMatchObject({ ok: true });
    expect(await stampAction(s.cardId, key())).toMatchObject({ ok: false, error: expect.stringContaining("premio") });
    expect(await redeemAction(s.cardId, key())).toMatchObject({ ok: true, card: { balance: 0 } });
    await asOwner(s);
    expect(await stampAction(s.cardId, key())).toMatchObject({ ok: true, card: { balance: 1 } });
  });
  it("sin sesion se redirige a /login y no se toca nada", async () => {
    const s = await setup();
    logout();
    expect(await redirectOf(() => stampAction(s.cardId, key()))).toBe("/login");
    expect(await redirectOf(() => lookupByPhoneAction("5551234567"))).toBe("/login");
    expect(await getBalance(s.tenantId, s.cardId)).toBe(0);
  });
  it("ids invalidos se rechazan sin llegar a la base", async () => {
    await scene();
    expect(await stampAction("no-es-uuid", key())).toEqual({ ok: false, error: "Solicitud invalida" });
    expect(await stampAction(crypto.randomUUID(), "no-es-uuid")).toEqual({ ok: false, error: "Solicitud invalida" });
  });
  it("un empleado de otro negocio no puede sellar esta tarjeta", async () => {
    const a = await setup();
    const b = await setup();
    await asStaff(b.tenantId, b.staffId);
    setClientIp("10.1.0.2");
    expect(await stampAction(a.cardId, key())).toMatchObject({ ok: false, error: "Tarjeta no encontrada" });
    expect(await getBalance(a.tenantId, a.cardId)).toBe(0);
  });
  it("limita la frecuencia por empleado (60/min)", async () => {
    await scene();
    let blocked: unknown = null;
    for (let i = 0; i < 61; i++) {
      const r = await lookupByPhoneAction("123");
      if (!r.ok && r.error.startsWith("Demasiadas")) blocked = r;
    }
    expect(blocked).toEqual({ ok: false, error: "Demasiadas operaciones, espera un momento" });
  });
  it("tras sellar queda programada la actualizacion de los pases (after)", async () => {
    const s = await scene();
    await stampAction(s.cardId, key());
    expect(ctx.afterTasks).toHaveLength(1);
    await flushAfter(); // con wallets configurados intenta actualizar; no debe lanzar aunque no haya dispositivos
  });
});
