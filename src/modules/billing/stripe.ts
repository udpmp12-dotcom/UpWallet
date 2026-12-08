import "server-only";
import Stripe from "stripe";
import { env } from "@/lib/env";

export type BillingConfig = { secretKey: string; webhookSecret: string; priceId: string };

/** null = facturacion desactivada (el grupo de variables de Stripe es todo o nada, lo garantiza env). */
export function billingConfig(): BillingConfig | null {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET || !env.STRIPE_PRICE_PRO) return null;
  return { secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET, priceId: env.STRIPE_PRICE_PRO };
}

let client: Stripe | null = null;

export function stripeClient(cfg: BillingConfig): Stripe {
  if (client) return client;
  // STRIPE_API_URL solo existe para apuntar a stripe-mock en pruebas
  const override = env.STRIPE_API_URL ? new URL(env.STRIPE_API_URL) : null;
  client = new Stripe(cfg.secretKey, {
    maxNetworkRetries: 2,
    ...(override && {
      protocol: override.protocol.replace(":", "") as "http" | "https",
      host: override.hostname,
      port: override.port || (override.protocol === "https:" ? 443 : 80),
    }),
  });
  return client;
}
