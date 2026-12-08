import { check, foreignKey, index, integer, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { cards } from "@/modules/customers/schema";
import { staff } from "@/modules/staff/schema";
import { tenants } from "@/modules/tenants/schema";

export const transactionType = pgEnum("transaction_type", ["stamp", "redeem", "adjust"]);

/**
 * Ledger append-only: los movimientos nunca se editan ni se borran (app_user solo tiene SELECT/INSERT).
 * El saldo de una tarjeta es SUM(amount). Corregir un error = una transaccion `adjust`.
 */
export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    cardId: uuid("card_id").notNull(),
    staffId: uuid("staff_id").notNull(), // quien lo registro: auditoria
    type: transactionType("type").notNull(),
    amount: integer("amount").notNull(), // stamp: +N, redeem: -N, adjust: +-N
    // Generada por el cliente por intento: un reintento no duplica el movimiento
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("transactions_tenant_idem_uq").on(t.tenantId, t.idempotencyKey),
    index("transactions_card_idx").on(t.tenantId, t.cardId, t.createdAt),
    check(
      "transactions_amount_sign",
      sql`(${t.type} = 'stamp' and ${t.amount} > 0) or (${t.type} = 'redeem' and ${t.amount} < 0) or (${t.type} = 'adjust' and ${t.amount} <> 0)`,
    ),
    foreignKey({
      name: "transactions_card_tenant_fk",
      columns: [t.cardId, t.tenantId],
      foreignColumns: [cards.id, cards.tenantId],
    }).onDelete("cascade"),
    // Sin cascade: el personal se desactiva, no se borra, para conservar la auditoria
    foreignKey({
      name: "transactions_staff_tenant_fk",
      columns: [t.staffId, t.tenantId],
      foreignColumns: [staff.id, staff.tenantId],
    }),
  ],
);

export type Transaction = typeof transactions.$inferSelect;
