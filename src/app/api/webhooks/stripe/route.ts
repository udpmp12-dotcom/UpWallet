import { logger } from "@/lib/logger";
import { handleStripeEvent } from "@/modules/billing/service";
import { billingConfig, stripeClient } from "@/modules/billing/stripe";

const MAX_BODY = 1_000_000; // los eventos de Stripe son pequenos

/**
 * Webhook de Stripe. La firma se verifica sobre el cuerpo CRUDO (por eso `req.text()`, no `req.json()`);
 * sin firma valida no se toca nada. Responde 5xx solo si el procesamiento fallo, para que Stripe reintente.
 */
export async function POST(req: Request) {
  const cfg = billingConfig();
  if (!cfg) return new Response(null, { status: 404 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return new Response(null, { status: 413 });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return new Response(null, { status: 413 });

  let event;
  try {
    // Tolerancia por defecto de 5 min: un evento capturado no se puede reenviar mas tarde
    event = stripeClient(cfg).webhooks.constructEvent(raw, signature, cfg.webhookSecret);
  } catch {
    return new Response(null, { status: 400 });
  }

  try {
    const outcome = await handleStripeEvent(event);
    logger.info("stripe webhook", { eventId: event.id, type: event.type, outcome });
    return Response.json({ received: true, outcome });
  } catch (e) {
    logger.error("stripe webhook: fallo al procesar", { eventId: event.id, type: event.type, error: String(e) });
    return new Response(null, { status: 500 });
  }
}
