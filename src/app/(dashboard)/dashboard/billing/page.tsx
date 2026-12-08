import { Icon } from "@/components/ui/icon";
import { requireRole } from "@/lib/auth/permissions";
import { openPortalAction, startCheckoutAction } from "@/modules/billing/actions";
import { PLANS } from "@/modules/billing/plans";
import { getEntitlements, getSubscription } from "@/modules/billing/service";
import { countCustomers } from "@/modules/customers/service";
import { countActiveStaff } from "@/modules/staff/service";

// Mensajes fijos por codigo: nunca se refleja texto de la URL
const ERRORS: Record<string, string> = {
  invalid: "Ya tienes una suscripción activa o la facturación no está disponible.",
  not_found: "Aún no tienes una suscripción que administrar.",
  rate: "Demasiados intentos. Espera un momento.",
  stripe: "No pudimos conectar con el proveedor de pagos. Intenta de nuevo.",
};

const STATUS_LABEL: Record<string, string> = {
  active: "Activa",
  trialing: "En periodo de prueba",
  past_due: "Pago pendiente",
  canceled: "Cancelada",
  unpaid: "Impaga",
  incomplete: "Pago sin completar",
  incomplete_expired: "Expirada",
  paused: "Pausada",
};

const statusTone = (s: string) => (s === "active" ? "ready" : s === "trialing" ? "ok" : "bad");

const fmt = (d: Date) => d.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });
const num = new Intl.NumberFormat("es-MX");

function Meter({ icon, label, used, limit }: { icon: "users" | "user"; label: string; used: number; limit: number | null }) {
  const ratio = limit === null ? 0 : Math.min(1, used / limit);
  const tone = ratio >= 1 ? "full" : ratio >= 0.8 ? "near" : "";
  return (
    <div className="usage-row">
      <div className="usage-head">
        <span className="usage-label">
          <Icon name={icon} size={18} />
          {label}
        </span>
        <span>
          <strong>{num.format(used)}</strong>
          <span className="muted"> {limit === null ? "· sin límite" : `de ${num.format(limit)}`}</span>
        </span>
      </div>
      {limit !== null && (
        <div className={`bar wide ${tone}`} role="img" aria-label={`${used} de ${limit} ${label.toLowerCase()}`}>
          <i style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
    </div>
  );
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; error?: string }> }) {
  const { tenantId } = await requireRole("owner");
  const { checkout, error } = await searchParams;
  const [ent, sub, customers, staff] = await Promise.all([
    getEntitlements(tenantId),
    getSubscription(tenantId),
    countCustomers(tenantId),
    countActiveStaff(tenantId),
  ]);

  const hasSub = !!sub && sub.status !== "none";
  const free = PLANS.free.limits;

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Facturación</h1>
          <p>Tu plan y el uso de tu cuenta.</p>
        </div>
      </div>

      {checkout === "success" && (
        <p role="status" className="notice">
          <Icon name="check" size={18} />
          <span>Gracias. Estamos confirmando tu pago; tu plan se actualiza en unos segundos.</span>
        </p>
      )}
      {checkout === "canceled" && (
        <p role="status" className="notice info">
          <span>No se realizó ningún cobro.</span>
        </p>
      )}
      {error && (
        <p role="alert" className="notice warn">
          <span>{ERRORS[error] ?? ERRORS.stripe}</span>
        </p>
      )}

      <div className="metrics-grid">
        <section className="panel" aria-labelledby="h-plan">
          <div className="panel-head">
            <h2 id="h-plan">Tu plan</h2>
            {hasSub && <span className={`pill ${statusTone(sub.status)}`}>{STATUS_LABEL[sub.status] ?? sub.status}</span>}
          </div>
          <p className="plan-name">{ent.planName}</p>
          {/* Fechas solo mientras el plan sigue vigente: una suscripcion cancelada no se renueva */}
          {ent.plan === "pro" && hasSub && sub.currentPeriodEnd && (
            <p className="muted">
              {sub.cancelAtPeriodEnd ? `Termina el ${fmt(sub.currentPeriodEnd)} (cancelada).` : `Se renueva el ${fmt(sub.currentPeriodEnd)}.`}
            </p>
          )}
          {sub?.status === "past_due" && (
            <p role="alert" className="notice warn">
              <span>No pudimos cobrar tu último pago. Actualiza tu método de pago.</span>
            </p>
          )}
          {ent.billingEnabled && ent.plan === "free" && (
            <p className="muted">
              Tu plan Gratis incluye hasta {free.maxCustomers} clientes y {free.maxStaff} empleados. Con Pro no hay límite en ninguno.
            </p>
          )}
          {!ent.billingEnabled && <p className="muted">La facturación no está configurada en este entorno, así que no hay límites.</p>}

          {ent.billingEnabled && (
            <div className="actions-row">
              {ent.plan === "free" && (
                <form action={startCheckoutAction}>
                  <button type="submit" className="primary">
                    <Icon name="wallet" size={18} />
                    Mejorar a Pro
                  </button>
                </form>
              )}
              {sub && (
                <form action={openPortalAction}>
                  <button type="submit" className={ent.plan === "free" ? "secondary" : "primary"}>
                    Administrar suscripción y facturas
                  </button>
                </form>
              )}
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="h-uso">
          <div className="panel-head">
            <h2 id="h-uso">Uso</h2>
          </div>
          <Meter icon="users" label="Clientes" used={customers} limit={ent.limits.maxCustomers} />
          <Meter icon="user" label="Empleados" used={staff} limit={ent.limits.maxStaff} />
        </section>
      </div>
    </main>
  );
}
