import type { DayPoint } from "@/modules/metrics/service";
import { axisTicks, chartPaths, labelIndexes } from "@/modules/metrics/view";

const fmt = new Intl.NumberFormat("es-MX");
const dayFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short" });
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

export type Serie = "visitas" | "canjes";

/** Grafica de area de visitas o canjes por dia (SVG; las etiquetas son HTML para que no se deformen). */
export function ActivityChart({ series, serie, days }: { series: DayPoint[]; serie: Serie; days: number }) {
  const values = series.map((p) => (serie === "visitas" ? p.visits : p.redemptions));
  const ticks = axisTicks(Math.max(0, ...values));
  const { line, area } = chartPaths(values, ticks.at(-1)!);
  const top = Math.max(1, ticks.at(-1)!);
  const dots = series.length <= 31; // con muchos dias los puntos se amontonan: solo la linea
  const total = values.reduce((a, b) => a + b, 0);
  const name = serie === "visitas" ? "Visitas" : "Canjes";

  return (
    <div className="chart" role="img" aria-label={`${name} por día, últimos ${days} días: ${total} en total`}>
      <div className="chart-y">
        {[...ticks].reverse().map((t) => (
          <span key={t}>{fmt.format(t)}</span>
        ))}
      </div>
      <div className="chart-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--accent)" }} stopOpacity="0.22" />
              <stop offset="1" style={{ stopColor: "var(--accent)" }} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0, 25, 50, 75].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="#e5e7eb" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area} fill="url(#area)" className="chart-area" />
          <path d={line} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {total === 0 && <p className="chart-empty">Sin {serie === "visitas" ? "visitas" : "canjes"} en este periodo.</p>}
        {dots && (
          <div className="chart-dots" aria-hidden="true">
            {values.map((v, i) => (
              <b key={series[i]!.day} style={{ left: `${series.length === 1 ? 50 : (i / (series.length - 1)) * 100}%`, top: `${100 - (v / top) * 100}%` }} />
            ))}
          </div>
        )}
        <div className="chart-hit" aria-hidden="true">
          {series.map((p, i) => (
            <i key={p.day} title={`${dayFmt.format(utc(p.day))}: ${values[i]} ${serie === "visitas" ? "visitas" : "canjes"}`} />
          ))}
        </div>
      </div>
      <div className="chart-x" aria-hidden="true">
        {labelIndexes(series.length).map((i) => (
          <span key={i}>{dayFmt.format(utc(series[i]!.day))}</span>
        ))}
      </div>
    </div>
  );
}
