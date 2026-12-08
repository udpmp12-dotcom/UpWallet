import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant-context";
import { env } from "@/lib/env";
import { AppError, isUniqueViolation } from "@/lib/errors";
import { signQr, signStaticCode, verifyQr } from "@/lib/security/qr-signing";
import { getEntitlements } from "@/modules/billing/service";
import { isWithinLimit } from "@/modules/billing/plans";
import { getActiveProgram } from "@/modules/programs/service";
import { cards, customers } from "./schema";
import type { ClaimCardInput } from "./validators";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Alta publica: crea cliente + tarjeta en el programa activo y devuelve el token del enlace.
 * El tenant lo decide quien llama a partir del slug, nunca un dato del formulario.
 */
export async function claimCard(tenantId: string, input: ClaimCardInput): Promise<{ token: string }> {
  const program = await getActiveProgram(tenantId);
  if (!program) throw new AppError("no_program", "Este negocio aun no tiene una tarjeta activa");

  // Limite del plan. El mensaje al cliente final no habla de facturacion: eso es asunto del negocio.
  const { limits } = await getEntitlements(tenantId);
  if (!isWithinLimit(limits.maxCustomers, await countCustomers(tenantId))) {
    throw new AppError("limit_reached", "Este negocio no puede registrar clientes nuevos por ahora");
  }

  const token = randomBytes(32).toString("base64url");
  try {
    await withTenant(tenantId, async (tx) => {
      const [customer] = await tx
        .insert(customers)
        .values({
          tenantId,
          name: input.name,
          phone: input.phone,
          email: input.email ?? null,
          consentAt: new Date(),
        })
        .returning({ id: customers.id });
      await tx
        .insert(cards)
        .values({ tenantId, programId: program.id, customerId: customer!.id, accessTokenHash: hashToken(token) });
    });
  } catch (e) {
    // Mensaje generico: no confirmar publicamente que un telefono ya es cliente
    if (isUniqueViolation(e)) throw new AppError("phone_taken", "No pudimos crear tu tarjeta. Pide ayuda al personal del negocio");
    throw e;
  }
  return { token };
}

/**
 * Emite un enlace nuevo para la tarjeta: el token anterior deja de funcionar al instante (si el cliente lo
 * perdio o se filtro, ya no sirve). El token solo viaja una vez, en la respuesta; en la DB queda su hash.
 */
export async function rotateCardToken(tenantId: string, cardId: string): Promise<{ token: string }> {
  const token = randomBytes(32).toString("base64url");
  const updated = await withTenant(tenantId, (tx) =>
    tx.update(cards).set({ accessTokenHash: hashToken(token) }).where(eq(cards.id, cardId)).returning({ id: cards.id }),
  );
  if (updated.length === 0) throw new AppError("not_found", "Tarjeta no encontrada");
  return { token };
}

/** Tarjeta a partir del token del enlace (el cliente no tiene cuenta: el token es su credencial). */
export async function getCardByToken(tenantId: string, token: string) {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({
        cardId: cards.id,
        programId: cards.programId,
        customerName: customers.name,
      })
      .from(cards)
      .innerJoin(customers, eq(customers.id, cards.customerId))
      .where(eq(cards.accessTokenHash, hashToken(token)));
    return row ?? null;
  });
}

export async function getCardById(tenantId: string, cardId: string) {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({ cardId: cards.id, programId: cards.programId, customerName: customers.name, createdAt: cards.createdAt })
      .from(cards)
      .innerJoin(customers, eq(customers.id, cards.customerId))
      .where(eq(cards.id, cardId));
    return row ?? null;
  });
}

/** Tenant de una tarjeta (funcion SECURITY DEFINER). Usar solo tras verificar un token que acredite esa tarjeta. */
export async function getTenantIdByCard(cardId: string): Promise<string | null> {
  const rows = await db.execute(sql`select auth_tenant_id_by_card(${cardId}::uuid) as id`);
  return (rows[0] as { id: string | null } | undefined)?.id ?? null;
}

/** Codigo permanente que lleva el pase de Wallet (el QR rotativo no puede vivir en un pase). */
export function issueWalletCode(tenantId: string, cardId: string): string {
  return signStaticCode(env.QR_SIGNING_SECRET, tenantId, cardId);
}

/** Busqueda manual para el personal (cliente sin telefono a la mano). Solo en el programa activo. */
export async function findCardByPhone(tenantId: string, phone: string) {
  const program = await getActiveProgram(tenantId);
  if (!program) return null;
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({ cardId: cards.id })
      .from(cards)
      .innerJoin(customers, eq(customers.id, cards.customerId))
      .where(and(eq(customers.phone, phone), eq(cards.programId, program.id)));
    return row?.cardId ?? null;
  });
}

/** QR firmado y de vida corta para una tarjeta. */
export function issueCardQr(tenantId: string, cardId: string): string {
  return signQr(env.QR_SIGNING_SECRET, tenantId, cardId);
}

/**
 * Valida el QR leido por el personal. El tenant esperado sale de la SESION del empleado:
 * un QR de otro negocio se rechaza aunque la firma sea valida.
 */
export function resolveQr(sessionTenantId: string, payload: string): string | null {
  const v = verifyQr(env.QR_SIGNING_SECRET, payload);
  return v && v.tenantId === sessionTenantId ? v.cardId : null;
}

export async function countCustomers(tenantId: string): Promise<number> {
  const [row] = await withTenant(tenantId, (tx) => tx.select({ n: sql<number>`count(*)::int` }).from(customers));
  return row?.n ?? 0;
}

export async function listCustomers(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select({
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
        email: customers.email,
        createdAt: customers.createdAt,
      })
      .from(customers)
      .orderBy(desc(customers.createdAt)),
  );
}
