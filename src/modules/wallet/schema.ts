import { foreignKey, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { cards } from "@/modules/customers/schema";
import { tenants } from "@/modules/tenants/schema";

/**
 * Dispositivos iOS que tienen el pase de una tarjeta (el protocolo de Apple los registra solos).
 * Con esto sabemos a quien avisar cuando cambia el saldo. Google no necesita tabla: se actualiza por id de objeto.
 */
export const walletRegistrations = pgTable(
  "wallet_registrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    cardId: uuid("card_id").notNull(),
    deviceId: text("device_id").notNull(), // deviceLibraryIdentifier que envia el iPhone
    pushToken: text("push_token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("wallet_reg_card_device_uq").on(t.cardId, t.deviceId),
    index("wallet_reg_tenant_card_idx").on(t.tenantId, t.cardId),
    foreignKey({
      name: "wallet_reg_card_tenant_fk",
      columns: [t.cardId, t.tenantId],
      foreignColumns: [cards.id, cards.tenantId],
    }).onDelete("cascade"),
  ],
);
