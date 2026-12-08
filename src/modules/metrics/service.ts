import "server-only";
import { sql } from "drizzle-orm";
import { withTenant } from "@/lib/db/tenant-context";
import { escapeLike, type CustomerFilter } from "./view";

// Modulo de solo lectura: junta datos de customers, transactions y programs en una sola vista. Es la unica
// excepcion a "un modulo no lee las tablas de otro", y por eso no escribe nada. Todo corre bajo RLS (withTenant).
//
// Los dias son dias calendario UTC (los negocios aun no tienen zona horaria propia).

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const INACTIVE_DAYS = 30;
const DAY_MS = 86_400_000;

export type InactiveCustomer = { id: string; name: string; phone: string; lastVisit: Date | null; daysAway: number };
export type DayPoint = { day: string; visits: number; redemptions: number };
export type StaffRow = { name: string; visits: number; stamps: number };
export type Metrics = {
  days: Period;
  customersTotal: number;
  customersNew: number;
  visits: number;
  stamps: number;
  redemptions: number;
  activeCustomers: number;
  rewardsReady: number; // tarjetas con saldo suficiente para canjear ahora mismo
  inactiveTotal: number;
  inactive: InactiveCustomer[];
  series: DayPoint[];
  byStaff: StaffRow[];
};

export const parsePeriod = (v: unknown): Period => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return (PERIODS as readonly number[]).includes(n) ? (n as Period) : 30;
};

const startOfUtcDay = (ms: number) => ms - (ms % DAY_MS);
const n = (v: unknown) => Number(v ?? 0);

export type PeriodTotals = Pick<Metrics, "customersNew" | "visits" | "stamps" | "redemptions">;
export type Activity = {
  id: string;
  kind: "stamp" | "redeem" | "join";
  customerName: string;
  rewardName: string | null;
  balance: number | null; // saldo de la tarjeta justo despues del sello
  required: number | null;
  at: Date;
};

/** Mismos totales que getMetrics, pero del periodo inmediato anterior (para comparar: "vs. periodo anterior"). */
export async function getPreviousTotals(tenantId: string, days: Period, now = new Date()): Promise<PeriodTotals> {
  const end = startOfUtcDay(now.getTime()) - (days - 1) * DAY_MS; // inicio del periodo actual = fin del anterior
  const until = new Date(end).toISOString();
  const since = new Date(end - days * DAY_MS).toISOString();

  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`
      select
        (select count(*) from customers where created_at >= ${since}::timestamptz and created_at < ${until}::timestamptz) as customers_new,
        (select count(*) from transactions where type = 'stamp' and created_at >= ${since}::timestamptz and created_at < ${until}::timestamptz) as visits,
        (select coalesce(sum(amount), 0) from transactions where type = 'stamp' and created_at >= ${since}::timestamptz and created_at < ${until}::timestamptz) as stamps,
        (select count(*) from transactions where type = 'redeem' and created_at >= ${since}::timestamptz and created_at < ${until}::timestamptz) as redemptions
    `)) as unknown as Record<string, unknown>[];
    return { customersNew: n(r?.customers_new), visits: n(r?.visits), stamps: n(r?.stamps), redemptions: n(r?.redemptions) };
  });
}

/** Ultimos sellos, canjes y altas de clientes, mezclados del mas nuevo al mas viejo. */
export async function getRecentActivity(tenantId: string, limit = 8): Promise<Activity[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      select * from (
        (select t.id::text as id, t.type::text as kind, cu.name, t.created_at as at,
                p.rules->>'rewardName' as reward_name,
                (p.rules->>'stampsRequired')::int as required,
                (select coalesce(sum(t2.amount), 0) from transactions t2
                  where t2.card_id = t.card_id and t2.tenant_id = t.tenant_id and (t2.created_at, t2.id) <= (t.created_at, t.id)) as balance
         from transactions t
         join cards c on c.id = t.card_id and c.tenant_id = t.tenant_id
         join customers cu on cu.id = c.customer_id and cu.tenant_id = c.tenant_id
         join programs p on p.id = c.program_id and p.tenant_id = c.tenant_id
         where t.type in ('stamp', 'redeem')
         order by t.created_at desc limit ${limit})
        union all
        (select cu.id::text, 'join', cu.name, cu.created_at, null, null, null
         from customers cu order by cu.created_at desc limit ${limit})
      ) a order by at desc limit ${limit}
    `)) as unknown as {
      id: string;
      kind: Activity["kind"];
      name: string;
      at: string;
      reward_name: string | null;
      required: number | null;
      balance: string | null;
    }[];
    return rows.map((r) => ({
      id: `${r.kind}-${r.id}`,
      kind: r.kind,
      customerName: r.name,
      rewardName: r.reward_name,
      balance: r.balance === null ? null : n(r.balance),
      required: r.required === null ? null : n(r.required),
      at: new Date(r.at),
    }));
  });
}

export async function getMetrics(tenantId: string, days: Period, now = new Date()): Promise<Metrics> {
  const today = startOfUtcDay(now.getTime());
  const since = new Date(today - (days - 1) * DAY_MS).toISOString();
  const tomorrow = new Date(today + DAY_MS).toISOString();
  const inactiveBefore = new Date(now.getTime() - INACTIVE_DAYS * DAY_MS).toISOString();

  return withTenant(tenantId, async (tx) => {
    const q = async <T>(query: ReturnType<typeof sql>) => (await tx.execute(query)) as unknown as T[];

    const [summary] = await q<Record<string, unknown>>(sql`
      select
        (select count(*) from customers) as customers_total,
        (select count(*) from customers where created_at >= ${since}::timestamptz) as customers_new,
        (select count(*) from transactions where type = 'stamp' and created_at >= ${since}::timestamptz) as visits,
        (select coalesce(sum(amount), 0) from transactions where type = 'stamp' and created_at >= ${since}::timestamptz) as stamps,
        (select count(*) from transactions where type = 'redeem' and created_at >= ${since}::timestamptz) as redemptions,
        (select count(distinct c.customer_id) from transactions t join cards c on c.id = t.card_id and c.tenant_id = t.tenant_id
           where t.type = 'stamp' and t.created_at >= ${since}::timestamptz) as active_customers,
        (select count(*) from (
           select c.id from cards c
           join programs p on p.id = c.program_id and p.tenant_id = c.tenant_id and p.status = 'active'
           left join transactions t on t.card_id = c.id and t.tenant_id = c.tenant_id
           group by c.id, p.rules
           having coalesce(sum(t.amount), 0) >= (p.rules->>'stampsRequired')::int
         ) ready) as rewards_ready
    `);

    const series = await q<{ day: string; visits: string; redemptions: string }>(sql`
      select to_char(d.day, 'YYYY-MM-DD') as day,
             count(t.id) filter (where t.type = 'stamp') as visits,
             count(t.id) filter (where t.type = 'redeem') as redemptions
      from generate_series((${since}::timestamptz at time zone 'UTC')::date, (${tomorrow}::timestamptz at time zone 'UTC')::date - 1, interval '1 day') as d(day)
      left join transactions t
        on (t.created_at at time zone 'UTC')::date = d.day::date
       and t.created_at >= ${since}::timestamptz and t.created_at < ${tomorrow}::timestamptz
       and t.type in ('stamp', 'redeem')
      group by d.day order by d.day
    `);

    const inactive = await q<{ id: string; name: string; phone: string; last_visit: string | null; last_activity: string; total: string }>(sql`
      select cu.id, cu.name, cu.phone, max(t.created_at) as last_visit,
             coalesce(max(t.created_at), cu.created_at) as last_activity,
             count(*) over () as total
      from customers cu
      left join cards c on c.customer_id = cu.id and c.tenant_id = cu.tenant_id
      left join transactions t on t.card_id = c.id and t.tenant_id = c.tenant_id and t.type = 'stamp'
      group by cu.id
      having coalesce(max(t.created_at), cu.created_at) < ${inactiveBefore}::timestamptz
      order by last_activity asc
      limit 10
    `);

    const byStaff = await q<{ name: string; visits: string; stamps: string }>(sql`
      select s.name, count(*) as visits, sum(t.amount) as stamps
      from transactions t join staff s on s.id = t.staff_id and s.tenant_id = t.tenant_id
      where t.type = 'stamp' and t.created_at >= ${since}::timestamptz
      group by s.id, s.name order by visits desc, s.name limit 10
    `);

    return {
      days,
      customersTotal: n(summary?.customers_total),
      customersNew: n(summary?.customers_new),
      visits: n(summary?.visits),
      stamps: n(summary?.stamps),
      redemptions: n(summary?.redemptions),
      activeCustomers: n(summary?.active_customers),
      rewardsReady: n(summary?.rewards_ready),
      inactiveTotal: n(inactive[0]?.total),
      inactive: inactive.map((r) => ({
        id: r.id,
        name: r.name,
        phone: r.phone,
        lastVisit: r.last_visit ? new Date(r.last_visit) : null, // db.execute devuelve timestamps como texto
        daysAway: Math.floor((now.getTime() - new Date(r.last_activity).getTime()) / DAY_MS),
      })),
      series: series.map((r) => ({ day: r.day, visits: n(r.visits), redemptions: n(r.redemptions) })),
      byStaff: byStaff.map((r) => ({ name: r.name, visits: n(r.visits), stamps: n(r.stamps) })),
    };
  });
}

export const CUSTOMERS_PER_PAGE = 25;

export type CustomerRow = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  createdAt: Date;
  balance: number | null; // saldo de su tarjeta (la del programa activo si tiene)
  required: number | null;
  rewardReady: boolean;
  visits: number;
  lastVisit: Date | null;
  inactive: boolean;
};
export type CustomerList = {
  rows: CustomerRow[];
  total: number; // con el filtro y la busqueda aplicados
  counts: { all: number; ready: number; inactive: number }; // sin busqueda: para las pestanas
  page: number;
  pages: number;
};

/** Clientes con su saldo, visitas y ultima visita. Solo lectura, como el resto de este modulo. */
export async function getCustomerList(
  tenantId: string,
  opts: { q?: string; filter?: CustomerFilter; page?: number } = {},
  now = new Date(),
): Promise<CustomerList> {
  const filter = opts.filter ?? "all";
  const page = Math.max(1, opts.page ?? 1);
  const q = (opts.q ?? "").trim().slice(0, 60);
  const inactiveBefore = new Date(now.getTime() - INACTIVE_DAYS * DAY_MS).toISOString();
  const like = `%${escapeLike(q)}%`;
  const digits = q.replace(/\D/g, ""); // el telefono se guarda solo con digitos: "55 5012" tambien debe encontrarlo
  const phoneLike = `%${digits}%`;

  return withTenant(tenantId, async (tx) => {
    // Una fila por cliente. Si tiene varias tarjetas, el saldo es el de la del programa activo (o la mas nueva).
    const base = sql`
      select cu.id, cu.name, cu.phone, cu.email, cu.created_at,
             pick.balance, pick.required,
             coalesce(pick.balance >= pick.required and pick.active, false) as reward_ready,
             coalesce(agg.visits, 0) as visits, agg.last_visit,
             coalesce(agg.last_visit, cu.created_at) < ${inactiveBefore}::timestamptz as inactive
      from customers cu
      left join lateral (
        select coalesce(sum(t.amount), 0) as balance, (p.rules->>'stampsRequired')::int as required, p.status = 'active' as active
        from cards c
        join programs p on p.id = c.program_id and p.tenant_id = c.tenant_id
        left join transactions t on t.card_id = c.id and t.tenant_id = c.tenant_id
        where c.customer_id = cu.id and c.tenant_id = cu.tenant_id
        group by c.id, p.id
        order by (p.status = 'active') desc, c.created_at desc
        limit 1
      ) pick on true
      left join lateral (
        select count(*) filter (where t.type = 'stamp') as visits, max(t.created_at) filter (where t.type = 'stamp') as last_visit
        from cards c join transactions t on t.card_id = c.id and t.tenant_id = c.tenant_id
        where c.customer_id = cu.id and c.tenant_id = cu.tenant_id
      ) agg on true`;
    const run = async <T>(query: ReturnType<typeof sql>) => (await tx.execute(query)) as unknown as T[];

    const [counts] = await run<{ total: string; ready: string; inactive: string }>(sql`
      select count(*) as total, count(*) filter (where reward_ready) as ready, count(*) filter (where inactive) as inactive
      from (${base}) b`);

    const rows = await run<{
      id: string; name: string; phone: string; email: string | null; created_at: string;
      balance: string | null; required: number | null; reward_ready: boolean; visits: string; last_visit: string | null; inactive: boolean; full_count: string;
    }>(sql`
      select b.*, count(*) over () as full_count
      from (${base}) b
      where (${q === ""} or b.name ilike ${like} escape '\\' or (${digits !== ""} and b.phone like ${phoneLike}))
        and (${filter === "all"} or (${filter === "ready"} and b.reward_ready) or (${filter === "inactive"} and b.inactive))
      order by b.created_at desc, b.id
      limit ${CUSTOMERS_PER_PAGE} offset ${(page - 1) * CUSTOMERS_PER_PAGE}`);

    // Pagina fuera de rango (p. ej. tras filtrar): no hay filas pero el total sigue siendo real
    const total = rows[0] ? n(rows[0].full_count) : n((await run<{ c: string }>(sql`
      select count(*) as c from (${base}) b
      where (${q === ""} or b.name ilike ${like} escape '\\' or (${digits !== ""} and b.phone like ${phoneLike}))
        and (${filter === "all"} or (${filter === "ready"} and b.reward_ready) or (${filter === "inactive"} and b.inactive))`))[0]?.c);

    return {
      rows: rows.map((r) => ({
        id: r.id,
        name: r.name,
        phone: r.phone,
        email: r.email,
        createdAt: new Date(r.created_at),
        balance: r.balance === null ? null : n(r.balance),
        required: r.required,
        rewardReady: r.reward_ready,
        visits: n(r.visits),
        lastVisit: r.last_visit ? new Date(r.last_visit) : null,
        inactive: r.inactive,
      })),
      total,
      counts: { all: n(counts?.total), ready: n(counts?.ready), inactive: n(counts?.inactive) },
      page,
      pages: Math.max(1, Math.ceil(total / CUSTOMERS_PER_PAGE)),
    };
  });
}
