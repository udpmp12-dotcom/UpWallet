import Link from "next/link";
import { ActivityChart, type Serie } from "@/components/dashboard/activity-chart";
import { Delta, Stat } from "@/components/dashboard/stat";
import { Icon } from "@/components/ui/icon";
import { requireRole } from "@/lib/auth/permissions";
import { getMetrics, getPreviousTotals, INACTIVE_DAYS, parsePeriod, PERIODS } from "@/modules/metrics/service";
import { formatPhone } from "@/modules/metrics/view";

type Search = { days?: string; serie?: string };

const fmt = new Intl.NumberFormat("es-MX");
const dayFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short" });
const yearFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", year: "numeric" });
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

export default async function MetricsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { tenantId } = await requireRole("owner");
  const sp = await searchParams;
  const days = parsePeriod(sp.days);
  const serie: Serie = sp.serie === "canjes" ? "canjes" : "visitas";
  const [m, prev] = await Promise.all([getMetrics(tenantId, days), getPreviousTotals(tenantId, days)]);

  const first = utc(m.series[0]!.day);
  const last = utc(m.series.at(-1)!.day);
  const total = m.series.reduce((a, p) => a + (serie === "visitas" ? p.visits : p.redemptions), 0);
  const topVisits = Math.max(1, ...m.byStaff.map((s) => s.visits));
  const base = `/dashboard/metrics?days=${days}`;

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Métricas</h1>
          <p>Cómo se mueve tu tarjeta de lealtad. Los días se cuentan en UTC.</p>
        </div>
        <nav aria-label="Periodo" className="range">
          <span>
            <Icon name="calendar" size={16} />
            {dayFmt.format(first)} – {dayFmt.format(last)} {yearFmt.format(last)}
          </span>
          {PERIODS.map((p) => (
            <Link key={p} href={`/dashboard/metrics?days=${p}&serie=${serie}`} aria-current={p === days ? "true" : undefined}>
              {p} días
            </Link>
          ))}
        </nav>
      </div>

      <section className="stats three" aria-label="Resumen">
        <Stat icon="visits" tone="amber" label="Visitas" value={m.visits} note={`${fmt.format(m.stamps)} sellos entregados`}>
          <Delta current={m.visits} previous={prev.visits} />
        </Stat>
        <Stat icon="gift" tone="green" label="Premios canjeados" value={m.redemptions} note="vs. periodo anterior">
          <Delta current={m.redemptions} previous={prev.redemptions} />
        </Stat>
        <Stat icon="user-plus" tone="blue" label="Clientes nuevos" value={m.customersNew} note="vs. periodo anterior">
          <Delta current={m.customersNew} previous={prev.customersNew} />
        </Stat>
        <Stat icon="users" tone="violet" label="Clientes activos" value={m.activeCustomers} note={`de ${fmt.format(m.customersTotal)} en total`} />
        <Stat icon="stamp" tone="green" label="Premios por canjear" value={m.rewardsReady} note="tarjetas completas ahora" />
        <Stat icon="calendar" tone="red" label="Clientes inactivos" value={m.inactiveTotal} note={`sin sellos en ${INACTIVE_DAYS}+ días`} />
      </section>

      <section className="panel" aria-labelledby="h-serie" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <div>
            <h2 id="h-serie">{serie === "visitas" ? "Visitas" : "Canjes"} por día</h2>
            <p>
              {fmt.format(total)} en {days} días
            </p>
          </div>
          <nav aria-label="Qué mostrar" className="toggle">
            <Link href={`${base}&serie=visitas`} aria-current={serie === "visitas" ? "true" : undefined}>
              Visitas
            </Link>
            <Link href={`${base}&serie=canjes`} aria-current={serie === "canjes" ? "true" : undefined}>
              Canjes
            </Link>
          </nav>
        </div>
        <ActivityChart series={m.series} serie={serie} days={days} />
      </section>

      <div className="metrics-grid">
        <section className="panel" aria-labelledby="h-equipo">
          <div className="panel-head">
            <h2 id="h-equipo">Por empleado</h2>
            <Link href="/dashboard/staff" className="link">
              Ver equipo
            </Link>
          </div>
          {m.byStaff.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Sin sellos en este periodo.
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="activity-table">
                <thead>
                  <tr>
                    <th>Empleado</th>
                    <th>Visitas</th>
                    <th className="num">Sellos</th>
                  </tr>
                </thead>
                <tbody>
                  {m.byStaff.map((s) => (
                    <tr key={s.name}>
                      <td>
                        <span className="who">
                          <span className="avatar" aria-hidden="true">
                            {initials(s.name)}
                          </span>
                          {s.name}
                        </span>
                      </td>
                      <td>
                        <span className="progress-cell">
                          <span className="bar" aria-hidden="true">
                            <i style={{ width: `${(s.visits / topVisits) * 100}%` }} />
                          </span>
                          {fmt.format(s.visits)}
                        </span>
                      </td>
                      <td className="num">{fmt.format(s.stamps)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="h-inactivos">
          <div className="panel-head">
            <div>
              <h2 id="h-inactivos">Clientes inactivos</h2>
              <p>
                {m.inactive.length === 0
                  ? `Nadie lleva más de ${INACTIVE_DAYS} días sin venir.`
                  : `${m.inactive.length} de ${fmt.format(m.inactiveTotal)}, los que llevan más tiempo sin sellar.`}
              </p>
            </div>
            <Link href="/dashboard/customers?filtro=inactive" className="link">
              Ver todos
            </Link>
          </div>
          {m.inactive.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table className="activity-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Teléfono</th>
                    <th>Última visita</th>
                  </tr>
                </thead>
                <tbody>
                  {m.inactive.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <span className="who">
                          <span className="avatar" aria-hidden="true">
                            {initials(c.name)}
                          </span>
                          {c.name}
                        </span>
                      </td>
                      <td className="muted" style={{ whiteSpace: "nowrap" }}>
                        {formatPhone(c.phone)}
                      </td>
                      <td className="muted" style={{ whiteSpace: "nowrap" }}>
                        {c.lastVisit ? `hace ${c.daysAway} días` : `Sin visitas (alta hace ${c.daysAway} d)`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
