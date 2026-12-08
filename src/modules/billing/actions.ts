"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/security/rate-limit";
import { openPortal, startCheckout } from "./service";

/** Ejecuta la accion y redirige a Stripe, o de vuelta con un codigo de error (nunca texto libre en la URL). */
async function goTo(tenantId: string, build: (tenantId: string) => Promise<string>): Promise<never> {
  if (!(await rateLimit(`billing:${tenantId}`, 10, 3600_000))) redirect("/dashboard/billing?error=rate");

  let url: string;
  try {
    url = await build(tenantId);
  } catch (e) {
    if (e instanceof AppError) redirect(`/dashboard/billing?error=${e.code}`);
    logger.error("billing: fallo al hablar con Stripe", { tenantId, error: String(e) });
    redirect("/dashboard/billing?error=stripe");
  }
  redirect(url);
}

/** Solo el dueno gestiona la facturacion; el tenant sale de la sesion. */
export async function startCheckoutAction(): Promise<void> {
  const { tenantId } = await requireRole("owner");
  await goTo(tenantId, startCheckout);
}

export async function openPortalAction(): Promise<void> {
  const { tenantId } = await requireRole("owner");
  await goTo(tenantId, openPortal);
}
