import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { percentChange } from "@/modules/metrics/view";

const fmt = new Intl.NumberFormat("es-MX");

export function Delta({ current, previous }: { current: number; previous: number }) {
  const c = percentChange(current, previous);
  const text = c.kind === "new" ? "Nuevo" : c.kind === "flat" ? "Igual" : `${c.kind === "up" ? "↑" : "↓"} ${c.pct}%`;
  return <span className={`delta ${c.kind === "new" ? "up" : c.kind}`}>{text}</span>;
}

export function Stat({ icon, tone, label, value, note, children }: { icon: IconName; tone: string; label: string; value: number; note?: string; children?: ReactNode }) {
  return (
    <div className="panel stat">
      <span className={`stat-icon tone-${tone}`}>
        <Icon name={icon} size={24} />
      </span>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{fmt.format(value)}</div>
        <div className="stat-note">
          {children}
          {note && <span>{note}</span>}
        </div>
      </div>
    </div>
  );
}
