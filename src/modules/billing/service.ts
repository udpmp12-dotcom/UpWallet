import "server-only";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { withTenant } from "@/lib/db/tenant-context";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getTenant } from "@/modules/tenants/service";
import { PLANS, UNLIMITED, planForStatus, type Limits, type PlanId } from "./plans";
import { stripeEvents, subscriptions, type SubscriptionRow } from "./schema";
import { billingConfig, stripeClient } from "./stripe";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const billingEnabled = () => billingConfig() !== null;

export async function getSubscription(tenantId: string): Promise<SubscriptionRow | null> {
  const [row] = await withTenant(tenantId, (tx) => tx.select().from(subscriptions));
  return row ?? null;
}

export type Entitlements = { plan: PlanId; planName: string; limits: Limits; billingEnabled: boolean };

/** Que puede hacer un negocio segun su suscripcion. Se consulta en cada punto donde hay un limite. */
export async function getEntitlements(tenantId: string): Promise<Entitlements> {
  if (!billingEnabled()) return { plan: "pro", planName: "Sin facturacion", limits: UNLIMITED, billingEnabled: false };
  const sub = await getSubscription(tenantId);
  const plan = planForStatus(sub?.status ?? "none");
  return { plan, planName: PLANS[plan].name, limits: PLANS[plan].limits, billingEnabled: true };
}

const returnUrl = (query = "") => `${env.NEXT_PUBLIC_APP_URL}/dashboard/billing${query}`;

/** Cliente de Stripe del negocio; se crea una sola vez (clave de idempotencia) y se guarda su id. */
async function ensureStripeCustomer(tenantId: string): Promise<SubscriptionRow> {
  const existing = await getSubscription(tenantId);
  if (existing) return existing;

  const cfg = billingConfig();
  if (!cfg) throw new AppError("invalid", "La facturacion no esta configurada");
  const tenant = await getTenant(tenantId);
  if (!tenant) throw new AppError("not_found", "Negocio no encontrado");

  const customer = await stripeClient(cfg).customers.create(
    { name: tenant.name, metadata: { tenantId } },
    { idempotencyKey: `loyalty-customer-${tenantId}` },
  );
  await withTenant(tenantId, (tx) =>
    tx.insert(subscriptions).values({ tenantId, stripeCustomerId: customer.id }).onConflictDoNothing(),
  );
  return (await getSubscription(tenantId))!;
}

/** Crea la sesion de Checkout para pasar a Pro y devuelve su URL. */
export async function startCheckout(tenantId: string): Promise<string> {
  const cfg = billingConfig();
  if (!cfg) throw new AppError("invalid", "La facturacion no esta configurada");

  const sub = await ensureStripeCustomer(tenantId);
  if (planForStatus(sub.status) === "pro") throw new AppError("invalid", "Ya tienes una suscripcion activa");

  const session = await stripeClient(cfg).checkout.sessions.create({
    mode: "subscription",
    customer: sub.stripeCustomerId,
    client_reference_id: tenantId,
    line_items: [{ price: cfg.priceId, quantity: 1 }],
    // La suscripcion hereda el tenantId: asi los webhooks saben a que negocio pertenece
    subscription_data: { metadata: { tenantId } },
    allow_promotion_codes: true,
    success_url: returnUrl("?checkout=success"),
    cancel_url: returnUrl("?checkout=canceled"),
  });
  if (!session.url) throw new Error("Stripe no devolvio la URL de Checkout");
  return session.url;
}

/** Portal de Stripe para cambiar tarjeta, ver facturas o cancelar. */
export async function openPortal(tenantId: string): Promise<string> {
  const cfg = billingConfig();
  if (!cfg) throw new AppError("invalid", "La facturacion no esta configurada");
  const sub = await getSubscription(tenantId);
  if (!sub) throw new AppError("not_found", "Aun no tienes una suscripcion");

  const session = await stripeClient(cfg).billingPortal.sessions.create({
    customer: sub.stripeCustomerId,
    return_url: returnUrl(),
  });
  return session.url;
}

const HANDLED = new Set(["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"]);

export type EventOutcome = "processed" | "duplicate" | "stale" | "ignored";

/**
 * Aplica un evento YA VERIFICADO (firma comprobada en la ruta del webhook).
 *  - Idempotente: el id del evento se registra en la misma transaccion que el cambio; si algo falla, todo se revierte y Stripe reintenta.
 *  - Tolerante al desorden: un evento mas viejo que el ultimo aplicado se ignora.
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<EventOutcome> {
  if (!HANDLED.has(event.type)) return "ignored";

  const sub = event.data.object as Stripe.Subscription;
  const tenantId = sub.metadata?.tenantId;
  if (!tenantId || !UUID.test(tenantId)) {
    logger.warn("stripe: suscripcion sin tenantId en metadata", { eventId: event.id, type: event.type });
    return "ignored";
  }
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  // En esta version de la API el fin del periodo vive en los items, no en la suscripcion
  const periodEndSec = sub.items?.data?.[0]?.current_period_end;
  const eventAt = new Date(event.created * 1000);

  try {
    return await withTenant(tenantId, async (tx): Promise<EventOutcome> => {
      const recorded = await tx
        .insert(stripeEvents)
        .values({ id: event.id, type: event.type })
        .onConflictDoNothing()
        .returning({ id: stripeEvents.id });
      if (recorded.length === 0) return "duplicate";

      const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId)).for("update");

      if (row && row.stripeCustomerId !== customerId) {
        logger.error("stripe: el cliente del evento no coincide con el del negocio", { eventId: event.id, tenantId });
        return "ignored";
      }
      if (row?.lastEventAt && row.lastEventAt > eventAt) return "stale";
      // Evento tardio de una suscripcion anterior (ya cancelada) no debe quitar el Pro de la nueva
      if (
        row?.stripeSubscriptionId &&
        row.stripeSubscriptionId !== sub.id &&
        planForStatus(row.status) === "pro" &&
        planForStatus(sub.status) !== "pro"
      ) {
        return "stale";
      }

      const values = {
        status: sub.status,
        stripeSubscriptionId: sub.id,
        currentPeriodEnd: periodEndSec ? new Date(periodEndSec * 1000) : null,
        cancelAtPeriodEnd: sub.cancel_at_period_end,
        lastEventAt: eventAt,
        updatedAt: new Date(),
      };
      if (row) await tx.update(subscriptions).set(values).where(eq(subscriptions.tenantId, tenantId));
      else await tx.insert(subscriptions).values({ tenantId, stripeCustomerId: customerId, ...values });
      return "processed";
    });
  } catch (e) {
    // Errores permanentes: reintentar no ayuda y Stripe insistiria por dias. Se descartan y quedan en el log.
    //  23503 = el negocio ya no existe; 23505 = ese customer/suscripcion de Stripe ya pertenece a otro negocio
    const pg = e as { code?: string; cause?: { code?: string } };
    const code = pg?.code ?? pg?.cause?.code;
    if (code === "23503" || code === "23505") {
      logger.error("stripe: evento descartado por conflicto permanente", { eventId: event.id, tenantId, pgCode: code });
      return "ignored";
    }
    throw e;
  }
}
