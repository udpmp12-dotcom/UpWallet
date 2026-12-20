import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { LocalTime } from "@/components/ui/local-time";
import { requireRole } from "@/lib/auth/permissions";
import { getCustomerList } from "@/modules/metrics/service";
import { formatPhone, parseCustomerFilter, parsePage, type CustomerFilter } from "@/modules/metrics/view";

type Search = { q?: string; filtro?: string; pagina?: string };

const fmt = new Intl.NumberFormat("es-MX");
const dateFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

const TABS: { filter: CustomerFilter; label: string }[] = [
  { filter: "all", label: "Todos" },
  { filter: "ready", label: "Con premio listo" },
  { filter: "inactive", label: "Inactivos" },
];

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { tenantId } = await requireRole("owner");
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 60);
  const filter = parseCustomerFilter(sp.filtro);
  const list = await getCustomerList(tenantId, { q, filter, page: parsePage(sp.pagina) });

  const href = (over: { filtro?: CustomerFilter; pagina?: number }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    const f = over.filtro ?? filter;
    if (f !== "all") p.set("filtro", f);
    if (over.pagina && over.pagina > 1) p.set("pagina", String(over.pagina));
    const qs = p.toString();
    return `/dashboard/customers${qs ? `?${qs}` : ""}`;
  };

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Clientes</h1>
          <p>{fmt.format(list.counts.all)} registrados en tu tarjeta.</p>
        </div>
        <form action="/dashboard/customers" role="search" className="search">
          <Icon name="search" size={18} />
          <input name="q" type="search" defaultValue={q} placeholder="Nombre o teléfono" aria-label="Buscar cliente" maxLength={60} />
          {filter !== "all" && <input type="hidden" name="filtro" value={filter} />}
          <button type="submit">Buscar</button>
        </form>
      </div>

      <section className="panel" aria-label="Lista de clientes">
        <nav aria-label="Filtrar clientes" className="toggle tabs">
          {TABS.map((t) => (
            <Link key={t.filter} href={href({ filtro: t.filter })} aria-current={filter === t.filter ? "true" : undefined}>
              {t.label} <span className="count">{fmt.format(list.counts[t.filter === "all" ? "all" : t.filter])}</span>
            </Link>
          ))}
        </nav>

        {list.rows.length === 0 ? (
          <p className="muted" style={{ margin: "16px 0 0" }}>
            {list.counts.all === 0
              ? "Aún no tienes clientes. Comparte tu enlace (lo encuentras en Inicio) para que se registren."
              : "Ningún cliente coincide con tu búsqueda."}
            {(q || filter !== "all") && (
              <>
                {" "}
                <Link href="/dashboard/customers">Ver todos</Link>
              </>
            )}
          </p>
        ) : (
          <>
            <div style={{ overflowX: "auto" }}>
              <table className="activity-table stack">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Teléfono</th>
                    <th>Sellos</th>
                    <th>Última visita</th>
                    <th>Cliente desde</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <span className="who">
                          <span className="avatar" aria-hidden="true">
                            {initials(c.name)}
                          </span>
                          <span>
                            {c.name}
                            {c.email && <small className="muted sub">{c.email}</small>}
                          </span>
                        </span>
                      </td>
                      <td className="muted" data-label="Teléfono" style={{ whiteSpace: "nowrap" }}>
                        {formatPhone(c.phone)}
                      </td>
                      <td data-label="Sellos">
                        {c.balance === null || c.required === null ? (
                          <span className="muted">—</span>
                        ) : (
                          <span className="progress-cell" title={`${c.balance} de ${c.required} sellos`}>
                            <span className="bar" aria-hidden="true">
                              <i style={{ width: `${Math.min(100, (c.balance / c.required) * 100)}%` }} />
                            </span>
                            {c.balance}/{c.required}
                          </span>
                        )}
                      </td>
                      <td className="muted" data-label="Última visita" style={{ whiteSpace: "nowrap" }}>
                        {c.lastVisit ? <LocalTime iso={c.lastVisit.toISOString()} /> : "Sin visitas"}
                      </td>
                      <td className="muted" data-label="Cliente desde" style={{ whiteSpace: "nowrap" }}>
                        {dateFmt.format(c.createdAt)}
                      </td>
                      <td data-label="Estado">
                        {c.rewardReady ? (
                          <span className="pill ready">Premio listo</span>
                        ) : c.inactive ? (
                          <span className="pill idle">Inactivo</span>
                        ) : (
                          <span className="pill ok">Activo</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pager">
              <span className="muted">
                {fmt.format(list.total)} {list.total === 1 ? "cliente" : "clientes"} · página {list.page} de {list.pages}
              </span>
              <span>
                {list.page > 1 && <Link href={href({ pagina: list.page - 1 })}>← Anterior</Link>}
                {list.page < list.pages && <Link href={href({ pagina: list.page + 1 })}>Siguiente →</Link>}
              </span>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
