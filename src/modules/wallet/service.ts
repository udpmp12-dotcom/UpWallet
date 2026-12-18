import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant-context";
import { env } from "@/lib/env";
import { MAX_STAMPS, MIN_STAMPS } from "@/lib/card-layout";
import { DEFAULT_STAMP } from "@/lib/stamps";
import { logger } from "@/lib/logger";
import { verifyWalletAuthToken, walletAuthToken } from "@/lib/security/qr-signing";
import { cards } from "@/modules/customers/schema";
import { getCardById, getTenantIdByCard, issueWalletCode } from "@/modules/customers/service";
import type { Brand } from "@/modules/tenants/brand";
import { getProgram, listPrograms } from "@/modules/programs/service";
import { getBrand, getLogo, getTenant, getTenantIdBySlug } from "@/modules/tenants/service";
import { getCardSummary, getLastMovementAt } from "@/modules/transactions/service";
import { buildPkpass, pushToDevices } from "./apple";
import { googleHeroPng } from "./google-images";
import { appleConfig, googleConfig } from "./config";
import { buildSaveUrl, patchClass, patchObject } from "./google";
import { walletRegistrations } from "./schema";

export type PassData = {
  tenantName: string;
  programId: string;
  programName: string;
  cardId: string;
  customerName: string;
  balance: number;
  required: number;
  rewardName: string;
  rewardReady: boolean;
  stamp?: string; // sello de las casillas llenas (lib/stamps.ts)
  walletCode: string;
  // Marca del negocio
  brandColor: string;
  textColor: string;
  logoPng: Buffer | null; // para Apple (se embebe en el pase)
  logoScale: number; // % del maximo (160 x 50 pt) que ocupa el logo en el pase de Apple
  logoUrl: string; // para Google (descarga publica); siempre responde una imagen
  heroUrl?: string | null; // para Google: imagen grande con la cuadricula de visitas (null si no cabe en la cuadricula)
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Que botones ofrecer. */
// ?v= cambia al cambiar el logo o el color: Google no reutiliza una copia vieja
const logoUrlFor = (slug: string, brand: Brand) =>
  `${env.NEXT_PUBLIC_APP_URL}/api/brand/${slug}/logo?v=${brand.logoVersion ?? brand.color.slice(1)}&g=1`;

// Imagen grande de Google: la URL cambia con las visitas, el color y el sello para que Google descargue la nueva
const heroUrlFor = (slug: string, cardId: string, v: { balance: number; required: number; color: string; stamp: string }) =>
  v.required >= MIN_STAMPS && v.required <= MAX_STAMPS
    ? `${env.NEXT_PUBLIC_APP_URL}/api/wallet/google/hero/${slug}/${cardId}?v=${v.balance}-${v.required}-${v.color.slice(1)}-${v.stamp}`
    : null;

/** Imagen grande del pase de Google (PNG). null si la tarjeta no existe o no cabe en la cuadricula. Nunca lanza. */
export async function googleHeroImage(tenantSlug: string, cardId: string): Promise<Buffer | null> {
  if (!UUID.test(cardId)) return null;
  try {
    const tenantId = await getTenantIdBySlug(tenantSlug);
    if (!tenantId) return null;
    const [summary, card, brand] = await Promise.all([getCardSummary(tenantId, cardId), getCardById(tenantId, cardId), getBrand(tenantId)]);
    if (!card) return null;
    const program = await getProgram(tenantId, card.programId);
    return await googleHeroPng(summary.required, summary.balance, brand.textColor, brand.color, program?.rules.stamp ?? DEFAULT_STAMP);
  } catch {
    return null;
  }
}

export function walletAvailability() {
  return { google: googleConfig() !== null, apple: appleConfig() !== null };
}

export async function getPassData(tenantId: string, cardId: string): Promise<PassData> {
  const [summary, card, tenant, brand, logo] = await Promise.all([
    getCardSummary(tenantId, cardId),
    getCardById(tenantId, cardId),
    getTenant(tenantId),
    getBrand(tenantId),
    getLogo(tenantId),
  ]);
  if (!card || !tenant) throw new Error("Tarjeta no encontrada");
  const program = await getProgram(tenantId, card.programId);
  const stamp = program?.rules.stamp ?? DEFAULT_STAMP;
  return {
    tenantName: tenant.name,
    programId: card.programId,
    programName: summary.programName,
    cardId,
    customerName: summary.customerName,
    balance: summary.balance,
    required: summary.required,
    rewardName: summary.rewardName,
    rewardReady: summary.rewardReady,
    stamp,
    walletCode: issueWalletCode(tenantId, cardId),
    brandColor: brand.color,
    textColor: brand.textColor,
    logoPng: logo?.png ?? null,
    logoScale: brand.logoScale,
    logoUrl: logoUrlFor(tenant.slug, brand),
    heroUrl: heroUrlFor(tenant.slug, cardId, { balance: summary.balance, required: summary.required, color: brand.color, stamp }),
  };
}

export async function googleSaveUrl(tenantId: string, cardId: string): Promise<string | null> {
  const cfg = googleConfig();
  if (!cfg) return null;
  return buildSaveUrl(cfg, await getPassData(tenantId, cardId), new URL(env.NEXT_PUBLIC_APP_URL).origin);
}

/**
 * Cuando "cambio" un pase por ultima vez: su ultimo movimiento, o el ultimo cambio de la tarjeta (reglas y textos) o de
 * la marca (color y logo). Debe coincidir con `auth_wallet_updates` (migracion 0012): si no, el iPhone y la descarga
 * discreparian sobre si hay algo nuevo.
 */
async function lastModified(tenantId: string, cardId: string): Promise<Date> {
  const [at, card, tenant] = await Promise.all([getLastMovementAt(tenantId, cardId), getCardById(tenantId, cardId), getTenant(tenantId)]);
  const program = card ? await getProgram(tenantId, card.programId) : null;
  const dates = [at, card?.createdAt, tenant?.brandUpdatedAt, program?.updatedAt].filter((d): d is Date => d instanceof Date);
  return dates.reduce((a, b) => (b > a ? b : a), new Date(0));
}

/** .pkpass de una tarjeta + su fecha de ultima modificacion. null si Apple Wallet no esta configurado. */
export async function applePassFile(tenantId: string, cardId: string) {
  const cfg = appleConfig();
  if (!cfg) return null;
  const buffer = await buildPkpass(cfg, await getPassData(tenantId, cardId), {
    authToken: walletAuthToken(env.QR_SIGNING_SECRET, cardId),
    webServiceUrl: `${env.NEXT_PUBLIC_APP_URL}/api/wallet/apple`,
  });
  return { buffer, lastModified: await lastModified(tenantId, cardId) };
}

/**
 * Autoriza una llamada del web service de Apple: el serial es el id de la tarjeta y el header
 * `Authorization: ApplePass <token>` lleva el HMAC de ese id. Solo con el token valido se consulta el tenant.
 */
export async function authorizeApplePass(
  passTypeId: string,
  serial: string,
  authorization: string | null,
): Promise<{ tenantId: string; cardId: string } | null> {
  const cfg = appleConfig();
  if (!cfg || passTypeId !== cfg.passTypeId || !UUID.test(serial)) return null;
  const token = authorization?.startsWith("ApplePass ") ? authorization.slice("ApplePass ".length) : "";
  if (!token || !verifyWalletAuthToken(env.QR_SIGNING_SECRET, serial, token)) return null;
  const tenantId = await getTenantIdByCard(serial);
  return tenantId ? { tenantId, cardId: serial } : null;
}

export async function registerDevice(tenantId: string, cardId: string, deviceId: string, pushToken: string) {
  return withTenant(tenantId, async (tx) => {
    const res = await tx
      .insert(walletRegistrations)
      .values({ tenantId, cardId, deviceId, pushToken })
      .onConflictDoUpdate({
        target: [walletRegistrations.cardId, walletRegistrations.deviceId],
        set: { pushToken },
      })
      .returning({ createdAt: walletRegistrations.createdAt });
    return res.length > 0;
  });
}

export async function unregisterDevice(tenantId: string, cardId: string, deviceId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .delete(walletRegistrations)
      .where(and(eq(walletRegistrations.cardId, cardId), eq(walletRegistrations.deviceId, deviceId))),
  );
}

/** "Que pases de este dispositivo cambiaron desde la etiqueta `since`". null = no hay cambios (204). */
export async function listUpdatedSerials(deviceId: string, since: Date | null) {
  const rows = (await db.execute(
    sql`select card_id, updated_at from auth_wallet_updates(${deviceId}, ${since?.toISOString() ?? null}::timestamptz)`,
  )) as unknown as { card_id: string; updated_at: string }[];
  if (rows.length === 0) return null;
  const newest = rows.reduce((m, r) => (new Date(r.updated_at) > m ? new Date(r.updated_at) : m), new Date(0));
  return { serialNumbers: rows.map((r) => r.card_id), lastUpdated: newest.toISOString() };
}

export async function getAppleLastModified(tenantId: string, cardId: string) {
  return lastModified(tenantId, cardId);
}

/**
 * Tras un sello o canje: empuja el cambio a los pases ya guardados (Google por API, Apple por push).
 * Nunca lanza: el movimiento ya esta registrado y un fallo de Wallet no debe afectarlo.
 */
export async function refreshPasses(tenantId: string, cardId: string): Promise<void> {
  const google = googleConfig();
  const apple = appleConfig();
  if (!google && !apple) return;

  try {
    const data = await getPassData(tenantId, cardId);

    if (google) {
      try {
        await patchObject(google, data);
      } catch (e) {
        logger.error("google wallet: fallo al actualizar el pase", { tenantId, cardId, error: String(e) });
      }
    }

    if (apple) {
      try {
        const regs = await withTenant(tenantId, (tx) =>
          tx
            .select({ pushToken: walletRegistrations.pushToken })
            .from(walletRegistrations)
            .where(eq(walletRegistrations.cardId, cardId)),
        );
        const outcomes = await pushToDevices(apple, regs.map((r) => r.pushToken));
        const gone = outcomes.filter((o) => o.status === 410).map((o) => o.token);
        if (gone.length > 0) {
          // El dispositivo ya no tiene el pase: se olvida su registro
          await withTenant(tenantId, (tx) =>
            tx
              .delete(walletRegistrations)
              .where(and(eq(walletRegistrations.cardId, cardId), inArray(walletRegistrations.pushToken, gone))),
          );
        }
        const failed = outcomes.filter((o) => o.status !== 200 && o.status !== 410);
        if (failed.length > 0) {
          logger.warn("apple wallet: push no entregado", { tenantId, cardId, statuses: failed.map((f) => f.status) });
        }
      } catch (e) {
        logger.error("apple wallet: fallo al notificar", { tenantId, cardId, error: String(e) });
      }
    }
  } catch (e) {
    logger.error("wallet: no se pudo preparar la actualizacion", { tenantId, cardId, error: String(e) });
  }
}

/**
 * Tras editar una tarjeta (nombre, premio, titular, pie): avisa a los iPhones con pases de ese programa para que
 * descarguen la version nueva. Google actualiza por clase y objeto, y en v1 no cambia por esto. Nunca lanza.
 */
export async function refreshProgramPasses(tenantId: string, programId: string): Promise<void> {
  const apple = appleConfig();
  if (!apple) return;
  try {
    const regs = await withTenant(tenantId, (tx) =>
      tx
        .select({ pushToken: walletRegistrations.pushToken })
        .from(walletRegistrations)
        .innerJoin(cards, eq(cards.id, walletRegistrations.cardId))
        .where(eq(cards.programId, programId)),
    );
    await pushToDevices(apple, [...new Set(regs.map((r) => r.pushToken))]);
  } catch (e) {
    logger.error("apple wallet: fallo al avisar el cambio de tarjeta", { tenantId, programId, error: String(e) });
  }
}

/**
 * Tras cambiar logo o color: Google actualiza la clase de cada programa (todos los pases la heredan) y a los
 * iPhones con pases del negocio se les avisa para que descarguen la version nueva. Nunca lanza.
 * Nota: el aviso a Apple va a todos los dispositivos registrados del negocio; con negocios muy grandes
 * conviene pasarlo a una cola.
 */
export async function refreshBrandInWallets(tenantId: string): Promise<void> {
  const google = googleConfig();
  const apple = appleConfig();
  if (!google && !apple) return;

  try {
    const [tenant, brand, programs] = await Promise.all([getTenant(tenantId), getBrand(tenantId), listPrograms(tenantId)]);
    if (!tenant) return;

    if (google) {
      for (const p of programs) {
        try {
          await patchClass(google, { programId: p.id, tenantName: tenant.name, brandColor: brand.color, logoUrl: logoUrlFor(tenant.slug, brand) });
        } catch (e) {
          logger.error("google wallet: fallo al actualizar la marca de la clase", { tenantId, programId: p.id, error: String(e) });
        }
      }
    }

    if (apple) {
      try {
        const regs = await withTenant(tenantId, (tx) => tx.select({ pushToken: walletRegistrations.pushToken }).from(walletRegistrations));
        await pushToDevices(apple, [...new Set(regs.map((r) => r.pushToken))]);
      } catch (e) {
        logger.error("apple wallet: fallo al avisar el cambio de marca", { tenantId, error: String(e) });
      }
    }
  } catch (e) {
    logger.error("wallet: no se pudo actualizar la marca", { tenantId, error: String(e) });
  }
}
