import { foreignKey, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { programs } from "@/modules/programs/schema";
import { tenants } from "@/modules/tenants/schema";

/** Cliente final de un negocio. Un mismo telefono puede existir en negocios distintos. */
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(), // solo digitos
    email: text("email"),
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("customers_tenant_phone_uq").on(t.tenantId, t.phone),
    unique("customers_id_tenant_uq").on(t.id, t.tenantId),
  ],
);

/** Inscripcion de un cliente a un programa. El saldo NO vive aqui: se deriva del ledger de transacciones. */
export const cards = pgTable(
  "cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    // SHA-256 del token del enlace de la tarjeta; el token solo lo conoce el cliente
    accessTokenHash: text("access_token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("cards_program_customer_uq").on(t.programId, t.customerId),
    unique("cards_id_tenant_uq").on(t.id, t.tenantId),
    index("cards_tenant_idx").on(t.tenantId),
    // Compuestas: garantizan que programa y cliente pertenecen al MISMO tenant que la tarjeta
    foreignKey({
      name: "cards_program_tenant_fk",
      columns: [t.programId, t.tenantId],
      foreignColumns: [programs.id, programs.tenantId],
    }).onDelete("cascade"),
    foreignKey({
      name: "cards_customer_tenant_fk",
      columns: [t.customerId, t.tenantId],
      foreignColumns: [customers.id, customers.tenantId],
    }).onDelete("cascade"),
  ],
);

export type Customer = typeof customers.$inferSelect;
export type Card = typeof cards.$inferSelect;
