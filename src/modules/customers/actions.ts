"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { AppError } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import type { FormState } from "@/modules/tenants/actions";
import { getTenant, getTenantIdBySlug } from "@/modules/tenants/service";
import { slug as slugSchema } from "@/modules/tenants/validators";
import { claimCard, getCardByToken, issueCardQr, rotateCardToken } from "./service";
import { claimCardInput } from "./validators";

/** El cliente pide un QR nuevo (el anterior vence en 90 s). Su credencial es el token del enlace. */
export async function refreshQrAction(tenantSlug: string, token: string): Promise<{ payload: string } | { error: string }> {
  if (token.length < 20 || token.length > 100) return { error: "invalid" };
  if (!(await rateLimit(`qr:${token.slice(0, 16)}`, 120, 3600_000))) return { error: "rate" };

  const tenantId = await getTenantIdBySlug(tenantSlug);
  const card = tenantId ? await getCardByToken(tenantId, token) : null;
  if (!tenantId || !card) return { error: "invalid" };
  return { payload: issueCardQr(tenantId, card.cardId) };
}

/** Alta publica del cliente final. `tenantSlug` llega ligado desde la pagina (bind), no del formulario. */
export async function claimCardAction(tenantSlug: string, _prev: FormState, formData: FormData): Promise<FormState> {
  // 10 altas por hora por IP
  if (!(await rateLimit(`claim:${await clientIp()}`, 10, 3600_000))) return { error: "Demasiados intentos. Intenta mas tarde" };

  const slug = slugSchema.safeParse(tenantSlug);
  const parsed = claimCardInput.safeParse(Object.fromEntries(formData));
  if (!slug.success) return { error: "Negocio no encontrado" };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos invalidos" };

  const tenantId = await getTenantIdBySlug(slug.data);
  if (!tenantId) return { error: "Negocio no encontrado" };

  let token: string;
  try {
    ({ token } = await claimCard(tenantId, parsed.data));
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  redirect(`/c/${slug.data}/card/${token}`);
}

export type ReissueResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * El personal reemite el enlace de un cliente que lo perdio. Exige estar en el negocio (sesion de personal),
 * invalida el enlace anterior y deja constancia en el log. El cliente lo recibe escaneando el QR en persona.
 */
export async function reissueCardLinkAction(cardId: string): Promise<ReissueResult> {
  const { tenantId, staffId } = await requireRole("staff", "owner");
  if (!(await rateLimit(`reissue:${staffId}`, 20, 3600_000))) return { ok: false, error: "Demasiados enlaces reemitidos. Intenta mas tarde" };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cardId)) return { ok: false, error: "Solicitud invalida" };

  try {
    const [{ token }, tenant] = await Promise.all([rotateCardToken(tenantId, cardId), getTenant(tenantId)]);
    if (!tenant) return { ok: false, error: "Negocio no encontrado" };
    logger.info("enlace de tarjeta reemitido", { tenantId, staffId, cardId });
    return { ok: true, url: `${env.NEXT_PUBLIC_APP_URL}/c/${tenant.slug}/card/${token}` };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}
