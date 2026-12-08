"use server";
import { after } from "next/server";
import { requireRole } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rate-limit";
import { findCardByPhone, resolveQr } from "@/modules/customers/service";
import { claimCardInput } from "@/modules/customers/validators";
import { refreshPasses } from "@/modules/wallet/service";
import { addStamp, getCardSummary, redeemReward, type CardSummary } from "./service";
import { cardIdInput, idempotencyKeyInput, qrPayloadInput } from "./validators";

export type ScanResult = { ok: true; card: CardSummary } | { ok: false; error: string };

const phoneOnly = claimCardInput.shape.phone;

/** Envuelve una accion de personal: autoriza, limita frecuencia y traduce errores de negocio. */
async function guarded(fn: (s: { tenantId: string; staffId: string }) => Promise<CardSummary>): Promise<ScanResult> {
  // Owner tambien puede operar el scanner
  const session = await requireRole("staff", "owner");
  if (!(await rateLimit(`scan:${session.staffId}`, 60, 60_000))) return { ok: false, error: "Demasiadas operaciones, espera un momento" };
  try {
    return { ok: true, card: await fn(session) };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}

/** El personal lee el QR del cliente. */
export async function lookupByQrAction(payload: string): Promise<ScanResult> {
  return guarded(async ({ tenantId }) => {
    const parsed = qrPayloadInput.safeParse(payload);
    const cardId = parsed.success ? resolveQr(tenantId, parsed.data) : null;
    // Mismo mensaje para firma invalida, expirado o de otro negocio
    if (!cardId) throw new AppError("invalid", "QR invalido o vencido. Pide al cliente que lo actualice");
    return getCardSummary(tenantId, cardId);
  });
}

/** Busqueda manual por telefono (cliente sin QR a la mano). */
export async function lookupByPhoneAction(phone: string): Promise<ScanResult> {
  return guarded(async ({ tenantId }) => {
    const parsed = phoneOnly.safeParse(phone);
    if (!parsed.success) throw new AppError("invalid", "Telefono invalido");
    const cardId = await findCardByPhone(tenantId, parsed.data);
    if (!cardId) throw new AppError("not_found", "No hay tarjeta con ese telefono");
    return getCardSummary(tenantId, cardId);
  });
}

export async function stampAction(cardId: string, idempotencyKey: string): Promise<ScanResult> {
  return guarded(async ({ tenantId, staffId }) => {
    const c = cardIdInput.safeParse(cardId);
    const k = idempotencyKeyInput.safeParse(idempotencyKey);
    if (!c.success || !k.success) throw new AppError("invalid", "Solicitud invalida");
    const card = await addStamp(tenantId, staffId, c.data, k.data);
    // Despues de responder al empleado: el pase del cliente se actualiza sin hacerlo esperar
    after(() => refreshPasses(tenantId, c.data));
    return card;
  });
}

export async function redeemAction(cardId: string, idempotencyKey: string): Promise<ScanResult> {
  return guarded(async ({ tenantId, staffId }) => {
    const c = cardIdInput.safeParse(cardId);
    const k = idempotencyKeyInput.safeParse(idempotencyKey);
    if (!c.success || !k.success) throw new AppError("invalid", "Solicitud invalida");
    const card = await redeemReward(tenantId, staffId, c.data, k.data);
    after(() => refreshPasses(tenantId, c.data));
    return card;
  });
}
