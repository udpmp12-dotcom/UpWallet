// Modulo puro: planes y limites. Cambiar un limite de producto = editar esta tabla.
export type PlanId = "free" | "pro";

/** null = sin limite */
export type Limits = { maxCustomers: number | null; maxStaff: number | null };

export const PLANS: Record<PlanId, { name: string; limits: Limits }> = {
  free: { name: "Gratis", limits: { maxCustomers: 50, maxStaff: 2 } },
  pro: { name: "Pro", limits: { maxCustomers: null, maxStaff: null } },
};

/** Estados de Stripe que dan acceso al plan Pro. past_due conserva el acceso mientras Stripe reintenta el cobro. */
const PRO_STATUSES = new Set(["active", "trialing", "past_due"]);

export const planForStatus = (status: string): PlanId => (PRO_STATUSES.has(status) ? "pro" : "free");

/** Sin Stripe configurado no hay a quien cobrar: no se aplican limites. */
export const UNLIMITED: Limits = { maxCustomers: null, maxStaff: null };

export function isWithinLimit(limit: number | null, current: number): boolean {
  return limit === null || current < limit;
}
