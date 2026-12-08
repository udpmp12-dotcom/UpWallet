import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { withTenant } from "@/lib/db/tenant-context";
import { AppError } from "@/lib/errors";
import { cards } from "@/modules/customers/schema";
import { getCardById } from "@/modules/customers/service";
import { getProgram } from "@/modules/programs/service";
import { transactions } from "./schema";

export type CardSummary = {
  cardId: string;
  customerName: string;
  programName: string;
  balance: number;
  required: number;
  rewardName: string;
  rewardReady: boolean;
};

type Tx = Parameters<Parameters<typeof withTenant>[1]>[0];

async function balanceOf(tx: Tx, tenantId: string, cardId: string): Promise<number> {
  const [row] = await tx
    .select({ balance: sql<number>`coalesce(sum(${transactions.amount}), 0)::int` })
    .from(transactions)
    .where(and(eq(transactions.tenantId, tenantId), eq(transactions.cardId, cardId)));
  return row?.balance ?? 0;
}

/** Contexto de una tarjeta: datos del cliente, reglas del programa y saldo derivado del ledger. */
async function loadCard(tenantId: string, cardId: string) {
  const card = await getCardById(tenantId, cardId);
  if (!card) throw new AppError("not_found", "Tarjeta no encontrada");
  const program = await getProgram(tenantId, card.programId);
  if (!program) throw new AppError("not_found", "Tarjeta no encontrada");
  return { card, program };
}

export async function getBalance(tenantId: string, cardId: string): Promise<number> {
  return withTenant(tenantId, (tx) => balanceOf(tx, tenantId, cardId));
}

/**
 * Si algun cliente ya tiene movimientos en el programa. Es un JOIN de solo lectura contra `cards` (excepcion
 * acotada a la regla de modulos: evita traer miles de ids de tarjetas a la aplicacion).
 */
export async function programHasMovements(tenantId: string, programId: string): Promise<boolean> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: transactions.id })
      .from(transactions)
      .innerJoin(cards, eq(cards.id, transactions.cardId))
      .where(eq(cards.programId, programId))
      .limit(1),
  );
  return row !== undefined;
}

/** Fecha del ultimo movimiento de la tarjeta (null si no hay). Sirve de "ultima modificacion" del pase. */
export async function getLastMovementAt(tenantId: string, cardId: string): Promise<Date | null> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ at: transactions.createdAt })
      .from(transactions)
      .where(and(eq(transactions.tenantId, tenantId), eq(transactions.cardId, cardId)))
      .orderBy(desc(transactions.createdAt))
      .limit(1),
  );
  return row?.at ?? null;
}

export async function getCardSummary(tenantId: string, cardId: string): Promise<CardSummary> {
  const { card, program } = await loadCard(tenantId, cardId);
  const balance = await getBalance(tenantId, cardId);
  return {
    cardId,
    customerName: card.customerName,
    programName: program.name,
    balance,
    required: program.rules.stampsRequired,
    rewardName: program.rules.rewardName,
    rewardReady: balance >= program.rules.stampsRequired,
  };
}

type Movement = { type: "stamp" | "redeem"; amount: number };

/**
 * Registra un movimiento de forma atomica:
 *  1. lock por tarjeta (dos empleados a la vez no pueden pasarse del saldo),
 *  2. si la idempotency key ya existe, devuelve ese resultado sin insertar de nuevo,
 *  3. valida reglas con el saldo actual,
 *  4. inserta la fila del ledger.
 */
async function record(
  tenantId: string,
  staffId: string,
  cardId: string,
  key: string,
  decide: (ctx: { balance: number; required: number; cooldownMinutes: number; lastStampAt: Date | null }) => Movement,
): Promise<CardSummary> {
  const { program } = await loadCard(tenantId, cardId);

  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${cardId}, 0))`);

    const [existing] = await tx
      .select({ cardId: transactions.cardId })
      .from(transactions)
      .where(and(eq(transactions.tenantId, tenantId), eq(transactions.idempotencyKey, key)));
    if (existing) {
      if (existing.cardId !== cardId) throw new AppError("invalid", "Solicitud invalida");
      return; // reintento: ya estaba registrado
    }

    const balance = await balanceOf(tx, tenantId, cardId);
    const [last] = await tx
      .select({ at: transactions.createdAt })
      .from(transactions)
      .where(and(eq(transactions.tenantId, tenantId), eq(transactions.cardId, cardId), eq(transactions.type, "stamp")))
      .orderBy(desc(transactions.createdAt))
      .limit(1);

    const move = decide({
      balance,
      required: program.rules.stampsRequired,
      cooldownMinutes: program.rules.cooldownMinutes,
      lastStampAt: last?.at ?? null,
    });
    await tx
      .insert(transactions)
      .values({ tenantId, cardId, staffId, type: move.type, amount: move.amount, idempotencyKey: key });
  });

  return getCardSummary(tenantId, cardId);
}

export function addStamp(tenantId: string, staffId: string, cardId: string, key: string) {
  return record(tenantId, staffId, cardId, key, ({ balance, required, cooldownMinutes, lastStampAt }) => {
    if (balance >= required) throw new AppError("reward_ready", "Tiene un premio disponible: canjealo antes de sellar");
    if (lastStampAt && cooldownMinutes > 0) {
      const waitMs = lastStampAt.getTime() + cooldownMinutes * 60_000 - Date.now();
      if (waitMs > 0) {
        throw new AppError("cooldown", `Ya se sello hace poco. Intenta de nuevo en ${Math.ceil(waitMs / 60_000)} min`);
      }
    }
    return { type: "stamp", amount: 1 };
  });
}

export function redeemReward(tenantId: string, staffId: string, cardId: string, key: string) {
  return record(tenantId, staffId, cardId, key, ({ balance, required }) => {
    if (balance < required) throw new AppError("no_reward", "Aun no tiene sellos suficientes para el premio");
    return { type: "redeem", amount: -required };
  });
}
