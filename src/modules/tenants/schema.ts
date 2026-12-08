import { customType, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  // Color de marca (#RRGGBB). El color del texto se deduce por contraste, no se guarda (ver brand.ts).
  brandColor: text("brand_color").notNull().default("#000000"),
  // Tamano del logo en las tarjetas y pases, en % del maximo que cabe (40 a 100). 100 = el maximo (ver brand.ts)
  logoScale: integer("logo_scale").notNull().default(100),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // Ultimo cambio de color, logo o tamano del logo. Los pases de Wallet ya guardados lo usan para saber que deben actualizarse
  brandUpdatedAt: timestamp("brand_updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Logo del negocio, ya normalizado a PNG (max 512 px) por logo.ts. Va aparte de `tenants` para que las
 * consultas del negocio no arrastren el binario. Se sirve por /api/brand/[slug]/logo.
 */
export const tenantLogos = pgTable("tenant_logos", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  png: bytea("png").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Tenant = typeof tenants.$inferSelect;
