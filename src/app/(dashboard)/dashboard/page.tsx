import Link from "next/link";
import { ActivityChart } from "@/components/dashboard/activity-chart";
import { Delta, Stat } from "@/components/dashboard/stat";
import { ApplePassPreview } from "@/components/customer/apple-pass-preview";
import { Icon, type IconName } from "@/components/ui/icon";
import { LocalTime } from "@/components/ui/local-time";
import { requireRole } from "@/lib/auth/permissions";
import { getMetrics, getPreviousTotals, getRecentActivity, parsePeriod, PERIODS, type Activity } from "@/modules/metrics/service";
import { getActiveProgram } from "@/modules/programs/service";
import { getStaffMember } from "@/modules/staff/service";
import { getBrand, getTenant } from "@/modules/tenants/service";

type Search = { days?: string; serie?: string };

const dayFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short" });
const yearFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", year: "numeric" });
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const fmt = new Intl.NumberFormat("es-MX");

function describe(a: Activity): { label: string; icon: IconName; detail: string } {
  if (a.kind === "join") return { label: "Nuevo cliente", icon: "user", detail: "Se unió a tu tarjeta de lealtad" };
  if (a.kind === "redeem") return { label: "Recompensa canjeada", icon: "gift", detail: a.rewardName ?? "Premio" };
  return { label: "Nuevo sello", icon: "check", detail: a.balance !== null && a.required ? `Visita registrada (${a.balance} de ${a.required})` : "Visita registrada" };
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { tenantId, staffId } = await requireRole("owner");
  const sp = await searchParams;
  const days = parsePeriod(sp.days);
  const serie = sp.serie === "canjes" ? "canjes" : "visitas";

  const [tenant, me, brand, program, m, prev, recent] = await Promise.all([
    getTenant(tenantId),
    getStaffMember(tenantId, staffId),
    getBrand(tenantId),
    getActiveProgram(tenantId),
    getMetrics(tenantId, days),
    getPreviousTotals(tenantId, days),
    getRecentActivity(tenantId, 8),
  ]);
  if (!tenant) return null;

  const base = `/dashboard?days=${days}`;
  const first = utc(m.series[0]!.day);
  const last = utc(m.series.at(-1)!.day);
  const logoSrc = brand.logoVersion ? `/api/brand/${tenant.slug}/logo?v=${brand.logoVersion}` : null;
  const firstName = me?.name.split(/\s+/)[0] ?? "";

  return (
    <main>
      <div className="page-head">
        <div>
          <p className="eyebrow greeting">{firstName ? `Hola, ${firstName}` : "Hola"}</p>
          <h1>Resumen</h1>
        </div>
        <nav aria-label="Periodo" className="range">
          <span>
            <Icon name="calendar" size={16} />
            {dayFmt.format(first)} – {dayFmt.format(last)} {yearFmt.format(last)}
          </span>
          {PERIODS.map((p) => (
            <Link key={p} href={`/dashboard?days=${p}&serie=${serie}`} aria-current={p === days ? "true" : undefined}>
              {p} días
            </Link>
          ))}
        </nav>
      </div>

      <section className="stats" aria-label="Resumen">
        <Stat icon="users" tone="blue" label="Clientes" value={m.customersTotal} note={`en ${days} días`}>
          <span className={`delta ${m.customersNew > 0 ? "up" : "flat"}`}>+{fmt.format(m.customersNew)} nuevos</span>
        </Stat>
        <Stat icon="stamp" tone="violet" label="Sellos otorgados" value={m.stamps} note="vs. periodo anterior">
          <Delta current={m.stamps} previous={prev.stamps} />
        </Stat>
        <Stat icon="gift" tone="green" label="Recompensas canjeadas" value={m.redemptions} note="vs. periodo anterior">
          <Delta current={m.redemptions} previous={prev.redemptions} />
        </Stat>
        <Stat icon="visits" tone="amber" label="Visitas" value={m.visits} note="vs. periodo anterior">
          <Delta current={m.visits} previous={prev.visits} />
        </Stat>
      </section>

      <div className="home-grid">
        <div className="home-main">
          <section className="panel" aria-labelledby="h-actividad">
            <div className="panel-head">
              <h2 id="h-actividad">Actividad de clientes</h2>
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

          <section className="panel" aria-labelledby="h-reciente">
            <div className="panel-head">
              <h2 id="h-reciente">Actividad reciente</h2>
              <Link href="/dashboard/customers" className="link">
                Ver clientes
              </Link>
            </div>
          {recent.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Sin movimientos todavía.
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="activity-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Acción</th>
                    <th>Detalle</th>
                    <th>Fecha y hora</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((a) => {
                    const d = describe(a);
                    return (
                      <tr key={a.id}>
                        <td>
                          <span className="who">
                            <span className="avatar" aria-hidden="true">
                              {initials(a.customerName)}
                            </span>
                            {a.customerName}
                          </span>
                        </td>
                        <td>
                          <span className={`kind ${a.kind}`}>
                            <Icon name={d.icon} size={18} />
                            {d.label}
                          </span>
                        </td>
                        <td className="muted">{d.detail}</td>
                        <td className="muted" style={{ whiteSpace: "nowrap" }}>
                          <LocalTime iso={a.at.toISOString()} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          </section>
        </div>

        <aside className="home-card" aria-labelledby="h-tarjeta">
          <h2 id="h-tarjeta">Mi tarjeta</h2>
          <p className="muted">{program ? program.name : "Sin tarjeta activa"}</p>
          <p className="preview-label">Vista previa</p>
          {program ? (
            <ApplePassPreview
              brand={{ color: brand.color, textColor: brand.textColor, logoSrc, logoScale: brand.logoScale }}
              businessName={tenant.name}
              rewardName={program.rules.rewardName}
              customerName="Ana"
              balance={Math.round(program.rules.stampsRequired * 0.7)}
              required={program.rules.stampsRequired}
            />
          ) : (
            <div className="empty-card" aria-label="Vista previa de tu tarjeta">
              <strong>{tenant.name}</strong>
              <ul aria-hidden="true">
                {Array.from({ length: 5 }, (_, i) => (
                  <li key={i} />
                ))}
              </ul>
              <p>5 compras = 1 recompensa</p>
            </div>
          )}
          <Link href="/dashboard/cards" className="btn-link">
            {program ? "Ver tarjeta" : "Crear tarjeta"}
          </Link>
        </aside>
      </div>
    </main>
  );
}
