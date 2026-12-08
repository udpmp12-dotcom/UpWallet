import { index, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { tenants } from "@/modules/tenants/schema";
import type { StampsRules } from "./validators";

// Se amplia con ALTER TYPE ... ADD VALUE cuando existan puntos, cashback, etc.
export const programType = pgEnum("program_type", ["stamps"]);
export const programStatus = pgEnum("program_status", ["active", "archived"]);

export const programs = pgTable(
  "programs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    type: programType("type").notNull(),
    name: text("name").notNull(),
    rules: jsonb("rules").$type<StampsRules>().notNull(), // validado con Zod al escribir y al leer
    status: programStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Ultimo cambio de reglas o textos. Los pases de Wallet ya guardados lo usan para saber que deben actualizarse
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Permite llaves foraneas compuestas (id, tenant_id) desde otras tablas
    unique("programs_id_tenant_uq").on(t.id, t.tenantId),
    index("programs_tenant_idx").on(t.tenantId, t.status),
  ],
);

export type Program = typeof programs.$inferSelect;
