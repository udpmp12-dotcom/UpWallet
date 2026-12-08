import { describe, expect, it } from "vitest";
import { getMetrics, getPreviousTotals, getRecentActivity, getCustomerList, CUSTOMERS_PER_PAGE, parsePeriod } from "@/modules/metrics/service";
import { adminSql, makeCard, makeStaff, makeTenantWithProgram } from "../helpers/db";

let seq = 0;
const ago = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString();

/** Siembra un movimiento con fecha controlada (el servicio real siempre usa now()). */
async function move(tenantId: string, cardId: string, staffId: string, type: "stamp" | "redeem", amount: number, createdAt: string) {
  await adminSql().unsafe(
    `insert into transactions (tenant_id, card_id, staff_id, type, amount, idempotency_key, created_at) values ($1,$2,$3,$4,$5,$6,$7)`,
    [tenantId, cardId, staffId, type, amount, `m-${seq++}`, createdAt],
  );
}

async function setup() {
  const t = await makeTenantWithProgram({ required: 5 });
  const emp = await makeStaff(t.tenantId, "ana");
  return { ...t, staffId: emp.staffId };
}

describe("metricas del dueno", () => {
  it("cuenta visitas, sellos y canjes solo dentro del periodo", async () => {
    const t = await setup();
    const a = await makeCard(t.tenantId, "A");
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(1));
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 2, ago(3));
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(20)); // fuera de 7, dentro de 30
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(60)); // solo en 90
    await move(t.tenantId, a.cardId, t.staffId, "redeem", -5, ago(2));
    await move(t.tenantId, a.cardId, t.staffId, "redeem", -5, ago(60)); // canje viejo: solo cuenta en 90

    const m7 = await getMetrics(t.tenantId, 7);
    expect(m7).toMatchObject({ visits: 2, stamps: 3, redemptions: 1, activeCustomers: 1 });
    expect((await getMetrics(t.tenantId, 30)).visits).toBe(3);
    expect((await getMetrics(t.tenantId, 90)).visits).toBe(4);
    expect((await getMetrics(t.tenantId, 30)).redemptions).toBe(1);
    expect((await getMetrics(t.tenantId, 90)).redemptions).toBe(2);
  });

  it("la serie trae un punto por dia (incluidos los vacios) y suma lo mismo que el total", async () => {
    const t = await setup();
    const a = await makeCard(t.tenantId, "A");
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(0, 0));
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(2));
    await move(t.tenantId, a.cardId, t.staffId, "redeem", -5, ago(2));
    for (const days of [7, 30, 90] as const) {
      const m = await getMetrics(t.tenantId, days);
      expect(m.series).toHaveLength(days);
      expect(new Set(m.series.map((p) => p.day)).size).toBe(days);
      expect(m.series.reduce((s, p) => s + p.visits, 0)).toBe(m.visits);
      expect(m.series.reduce((s, p) => s + p.redemptions, 0)).toBe(m.redemptions);
    }
    const m = await getMetrics(t.tenantId, 7);
    expect(m.series.at(-1)!.visits).toBe(1); // hoy
    expect(m.series.filter((p) => p.visits === 0)).toHaveLength(5);
  });

  it("clientes activos son distintos, aunque sellen varias veces", async () => {
    const t = await setup();
    const [a, b] = [await makeCard(t.tenantId, "A"), await makeCard(t.tenantId, "B")];
    await makeCard(t.tenantId, "C");
    for (const c of [a, a, b]) await move(t.tenantId, c.cardId, t.staffId, "stamp", 1, ago(1));
    const m = await getMetrics(t.tenantId, 30);
    expect(m).toMatchObject({ visits: 3, activeCustomers: 2, customersTotal: 3, customersNew: 3 });
  });

  it("premios por canjear: saldo >= sellos requeridos, y baja tras canjear", async () => {
    const t = await setup();
    const [a, b] = [await makeCard(t.tenantId, "A"), await makeCard(t.tenantId, "B")];
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 5, ago(1));
    await move(t.tenantId, b.cardId, t.staffId, "stamp", 4, ago(1));
    expect((await getMetrics(t.tenantId, 30)).rewardsReady).toBe(1);
    await move(t.tenantId, a.cardId, t.staffId, "redeem", -5, ago(0, 1));
    expect((await getMetrics(t.tenantId, 30)).rewardsReady).toBe(0);
  });

  it("inactivos: sin sello en 30+ dias o que nunca sellaron; los recientes no salen; el mas antiguo va primero", async () => {
    const t = await setup();
    const [viejo, reciente] = [
      await makeCard(t.tenantId, "Viejo"),
      await makeCard(t.tenantId, "Reciente"),
    ];
    await makeCard(t.tenantId, "Nunca");
    await makeCard(t.tenantId, "Nuevo");
    await move(t.tenantId, viejo.cardId, t.staffId, "stamp", 1, ago(40));
    await move(t.tenantId, reciente.cardId, t.staffId, "stamp", 1, ago(5));
    await move(t.tenantId, reciente.cardId, t.staffId, "stamp", 1, ago(50)); // el ultimo sello cuenta, no el primero
    await adminSql().unsafe(`update customers set created_at = $2 where tenant_id = $1 and name = 'Nunca'`, [t.tenantId, ago(45)]);

    const m = await getMetrics(t.tenantId, 30);
    expect(m.inactiveTotal).toBe(2);
    expect(m.inactive.map((c) => c.name)).toEqual(["Nunca", "Viejo"]);
    expect(m.inactive[0]).toMatchObject({ lastVisit: null, daysAway: 45 });
    expect(m.inactive[1]!.daysAway).toBe(40);
    expect(m.inactive[1]!.lastVisit).toBeInstanceOf(Date);
  });

  it("la lista de inactivos se limita a 10 pero el total es real", async () => {
    const t = await setup();
    for (let i = 0; i < 12; i++) await makeCard(t.tenantId, `C${i}`);
    await adminSql().unsafe(`update customers set created_at = $2 where tenant_id = $1`, [t.tenantId, ago(60)]);
    const m = await getMetrics(t.tenantId, 30);
    expect(m.inactive).toHaveLength(10);
    expect(m.inactiveTotal).toBe(12);
  });

  it("por empleado: visitas y sellos, ordenado", async () => {
    const t = await setup();
    const bea = await makeStaff(t.tenantId, "bea");
    const a = await makeCard(t.tenantId, "A");
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(1));
    await move(t.tenantId, a.cardId, bea.staffId, "stamp", 2, ago(1));
    await move(t.tenantId, a.cardId, bea.staffId, "stamp", 1, ago(2));
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(40)); // fuera del periodo
    const m = await getMetrics(t.tenantId, 30);
    expect(m.byStaff).toEqual([
      { name: "Emp bea", visits: 2, stamps: 3 },
      { name: "Emp ana", visits: 1, stamps: 1 },
    ]);
  });

  it("negocio sin datos devuelve ceros, no errores", async () => {
    const t = await makeTenantWithProgram();
    const m = await getMetrics(t.tenantId, 30);
    expect(m).toMatchObject({ visits: 0, stamps: 0, redemptions: 0, customersTotal: 0, rewardsReady: 0, inactiveTotal: 0, inactive: [], byStaff: [] });
    expect(m.series).toHaveLength(30);
  });

  it("aislamiento: no cuenta nada de otro negocio", async () => {
    const [a, b] = [await setup(), await setup()];
    const ca = await makeCard(a.tenantId, "De A");
    await move(a.tenantId, ca.cardId, a.staffId, "stamp", 5, ago(1));
    const mb = await getMetrics(b.tenantId, 90);
    expect(mb).toMatchObject({ visits: 0, customersTotal: 0, rewardsReady: 0, byStaff: [] });
    expect((await getMetrics(a.tenantId, 90)).visits).toBe(1);
  });

  it("parsePeriod acepta 7/30/90 y cae a 30 con cualquier otra cosa", () => {
    expect([parsePeriod("7"), parsePeriod("90"), parsePeriod(["7", "30"])]).toEqual([7, 90, 7]);
    expect([parsePeriod("5"), parsePeriod("abc"), parsePeriod(undefined), parsePeriod("30; drop")]).toEqual([30, 30, 30, 30]);
  });
});

describe("inicio del dueno: comparacion y actividad reciente", () => {
  it("el periodo anterior es la ventana inmediata anterior, sin traslape con la actual", async () => {
    const t = await setup();
    const a = await makeCard(t.tenantId, "A");
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 2, ago(1)); // periodo actual (7): no cuenta en el anterior
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(8)); // anterior
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 3, ago(12)); // anterior
    await move(t.tenantId, a.cardId, t.staffId, "redeem", -5, ago(9)); // anterior
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 1, ago(20)); // dos periodos atras
    await adminSql().unsafe(`update customers set created_at = $2 where tenant_id = $1`, [t.tenantId, ago(10)]);

    const prev = await getPreviousTotals(t.tenantId, 7);
    expect(prev).toEqual({ customersNew: 1, visits: 2, stamps: 4, redemptions: 1 });
    // y lo que sumado cuenta el periodo actual no se repite en el anterior
    expect(await getMetrics(t.tenantId, 7)).toMatchObject({ visits: 1, stamps: 2, redemptions: 0, customersNew: 0 });
  });

  it("negocio sin datos: ceros", async () => {
    const t = await makeTenantWithProgram();
    expect(await getPreviousTotals(t.tenantId, 30)).toEqual({ customersNew: 0, visits: 0, stamps: 0, redemptions: 0 });
  });

  it("actividad reciente: sellos con su saldo, canjes con el premio y altas, del mas nuevo al mas viejo", async () => {
    const t = await setup();
    const a = await makeCard(t.tenantId, "Lucia");
    const b = await makeCard(t.tenantId, "Carlos");
    await adminSql().unsafe(`update customers set created_at = $2 where tenant_id = $1 and name = 'Lucia'`, [t.tenantId, ago(5)]);
    await adminSql().unsafe(`update customers set created_at = $2 where tenant_id = $1 and name = 'Carlos'`, [t.tenantId, ago(4)]);
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 2, ago(3));
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 3, ago(2)); // saldo 5 = completa
    await move(t.tenantId, a.cardId, t.staffId, "redeem", -5, ago(1));
    await move(t.tenantId, b.cardId, t.staffId, "stamp", 1, ago(0, 2));
    await move(t.tenantId, b.cardId, t.staffId, "stamp", 1, ago(0, 1));

    const rows = await getRecentActivity(t.tenantId, 20);
    expect(rows.map((r) => [r.kind, r.customerName])).toEqual([
      ["stamp", "Carlos"],
      ["stamp", "Carlos"],
      ["redeem", "Lucia"],
      ["stamp", "Lucia"],
      ["stamp", "Lucia"],
      ["join", "Carlos"],
      ["join", "Lucia"],
    ]);
    expect(rows[0]).toMatchObject({ balance: 2, required: 5 }); // el sello mas nuevo de Carlos deja saldo 2
    expect(rows[1]).toMatchObject({ balance: 1 });
    expect(rows[2]).toMatchObject({ rewardName: "Premio" });
    expect(rows[3]).toMatchObject({ balance: 5 }); // el saldo es el de ese momento, no el actual (0)
    expect(rows[4]).toMatchObject({ balance: 2 });
    expect(rows[5]).toMatchObject({ balance: null, required: null });
    expect(rows[0]!.at).toBeInstanceOf(Date);
  });

  it("actividad reciente: respeta el limite, ignora los ajustes y no mezcla negocios", async () => {
    const [x, y] = [await setup(), await setup()];
    const a = await makeCard(x.tenantId, "Ana");
    for (let i = 0; i < 4; i++) await move(x.tenantId, a.cardId, x.staffId, "stamp", 1, ago(0, i));
    await adminSql().unsafe(
      `insert into transactions (tenant_id, card_id, staff_id, type, amount, idempotency_key) values ($1,$2,$3,'adjust',-1,$4)`,
      [x.tenantId, a.cardId, x.staffId, `adj-${seq++}`],
    );
    expect(await getRecentActivity(x.tenantId, 3)).toHaveLength(3);
    expect((await getRecentActivity(x.tenantId, 20)).filter((r) => r.kind !== "join")).toHaveLength(4);
    expect(await getRecentActivity(y.tenantId)).toEqual([]);
  });
});

describe("lista de clientes", () => {
  it("trae saldo, visitas, ultima visita y estado de cada cliente", async () => {
    const t = await setup(); // programa de 5 sellos
    const [ana, beto, cris] = [await makeCard(t.tenantId, "Ana"), await makeCard(t.tenantId, "Beto"), await makeCard(t.tenantId, "Cris")];
    await move(t.tenantId, ana.cardId, t.staffId, "stamp", 3, ago(2));
    await move(t.tenantId, ana.cardId, t.staffId, "stamp", 2, ago(1)); // saldo 5: premio listo
    await move(t.tenantId, beto.cardId, t.staffId, "stamp", 1, ago(40)); // inactivo
    await adminSql().unsafe(`update customers set created_at = $2 where tenant_id = $1 and name in ('Beto')`, [t.tenantId, ago(60)]);
    const l = await getCustomerList(t.tenantId);
    const by = Object.fromEntries(l.rows.map((r) => [r.name, r]));
    expect(by.Ana).toMatchObject({ balance: 5, required: 5, rewardReady: true, visits: 2, inactive: false });
    expect(by.Ana!.lastVisit).toBeInstanceOf(Date);
    expect(by.Beto).toMatchObject({ balance: 1, rewardReady: false, visits: 1, inactive: true });
    expect(by.Cris).toMatchObject({ balance: 0, visits: 0, lastVisit: null, inactive: false });
    expect(l.counts).toEqual({ all: 3, ready: 1, inactive: 1 });
    expect(cris.cardId).toBeTruthy();
  });

  it("canjear baja el saldo y quita el premio listo", async () => {
    const t = await setup();
    const a = await makeCard(t.tenantId, "Ana");
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 5, ago(2));
    await move(t.tenantId, a.cardId, t.staffId, "redeem", -5, ago(1));
    const [r] = (await getCustomerList(t.tenantId)).rows;
    expect(r).toMatchObject({ balance: 0, rewardReady: false, visits: 1 });
  });

  it("filtros y busqueda (nombre sin importar mayusculas, telefono con espacios, comodines como texto)", async () => {
    const t = await setup();
    const [ana, beto] = [await makeCard(t.tenantId, "Ana Lopez"), await makeCard(t.tenantId, "Beto 100%")];
    await move(t.tenantId, ana.cardId, t.staffId, "stamp", 5, ago(1));
    await adminSql().unsafe(`update customers set phone = '5550123456' where tenant_id = $1 and name = 'Ana Lopez'`, [t.tenantId]);
    expect((await getCustomerList(t.tenantId, { filter: "ready" })).rows.map((r) => r.name)).toEqual(["Ana Lopez"]);
    expect((await getCustomerList(t.tenantId, { q: "ANA" })).rows.map((r) => r.name)).toEqual(["Ana Lopez"]);
    expect((await getCustomerList(t.tenantId, { q: "55 5012" })).rows.map((r) => r.name)).toEqual(["Ana Lopez"]);
    expect((await getCustomerList(t.tenantId, { q: "100%" })).rows.map((r) => r.name)).toEqual(["Beto 100%"]);
    expect((await getCustomerList(t.tenantId, { q: "%" })).rows.map((r) => r.name)).toEqual(["Beto 100%"]); // % literal, no comodin
    expect((await getCustomerList(t.tenantId, { q: "zzz" })).total).toBe(0);
    expect((await getCustomerList(t.tenantId, { q: "ana" })).counts.all).toBe(2); // las pestanas no dependen de la busqueda
    expect(beto.cardId).toBeTruthy();
  });

  it("pagina de a 25, del mas nuevo al mas viejo, y una pagina de mas no rompe el total", async () => {
    const t = await setup();
    for (let i = 0; i < CUSTOMERS_PER_PAGE + 3; i++) await makeCard(t.tenantId, `C${i}`);
    const p1 = await getCustomerList(t.tenantId, { page: 1 });
    const p2 = await getCustomerList(t.tenantId, { page: 2 });
    expect([p1.rows.length, p2.rows.length, p1.total, p1.pages]).toEqual([CUSTOMERS_PER_PAGE, 3, CUSTOMERS_PER_PAGE + 3, 2]);
    expect(new Set([...p1.rows, ...p2.rows].map((r) => r.id)).size).toBe(CUSTOMERS_PER_PAGE + 3);
    const p9 = await getCustomerList(t.tenantId, { page: 9 });
    expect([p9.rows.length, p9.total]).toEqual([0, CUSTOMERS_PER_PAGE + 3]);
  });

  it("cliente con tarjeta archivada y otra activa muestra la del programa activo; sin tarjeta no rompe", async () => {
    const t = await setup();
    const a = await makeCard(t.tenantId, "Ana");
    await move(t.tenantId, a.cardId, t.staffId, "stamp", 2, ago(1));
    await adminSql().unsafe(`update programs set status = 'archived' where tenant_id = $1`, [t.tenantId]);
    const { createProgram } = await import("@/modules/programs/service");
    const p2 = await createProgram(t.tenantId, { name: "Nueva", stampsRequired: 8, rewardName: "Otro", cooldownMinutes: 0 });
    await adminSql().unsafe(`insert into cards (tenant_id, program_id, customer_id, access_token_hash) select tenant_id, $2, customer_id, 'h-' || gen_random_uuid() from cards where tenant_id = $1`, [t.tenantId, p2]);
    await adminSql().unsafe(`insert into customers (tenant_id, name, phone, consent_at) values ($1, 'Sin tarjeta', '5559990000', now())`, [t.tenantId]);
    const by = Object.fromEntries((await getCustomerList(t.tenantId)).rows.map((r) => [r.name, r]));
    expect(by.Ana).toMatchObject({ balance: 0, required: 8, visits: 1 }); // saldo y meta de la tarjeta activa; las visitas cuentan todas
    expect(by["Sin tarjeta"]).toMatchObject({ balance: null, required: null, rewardReady: false, visits: 0 });
  });

  it("aislamiento entre negocios", async () => {
    const [a, b] = [await setup(), await setup()];
    await makeCard(a.tenantId, "De A");
    expect((await getCustomerList(b.tenantId)).total).toBe(0);
    expect((await getCustomerList(b.tenantId, { q: "De A" })).rows).toEqual([]);
  });
});
