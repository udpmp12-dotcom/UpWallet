import { boolean, index, integer, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { tenants } from "@/modules/tenants/schema";

export const staffRole = pgEnum("staff_role", ["owner", "staff"]);

/**
 * Personas que operan un negocio.
 * - owner: entra con email + password al dashboard
 * - staff: entra con username + PIN al scanner
 */
export const staff = pgTable(
  "staff",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    role: staffRole("role").notNull(),
    name: text("name").notNull(),
    email: text("email").unique(), // guardado en minusculas; solo owners
    username: text("username"), // solo staff, unico por negocio
    secretHash: text("secret_hash").notNull(), // scrypt de password (owner) o PIN (staff)
    active: boolean("active").notNull().default(true),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("staff_tenant_username_uq").on(t.tenantId, t.username),
    // Permite llaves foraneas compuestas (id, tenant_id), p. ej. desde el ledger
    unique("staff_id_tenant_uq").on(t.id, t.tenantId),
    index("staff_tenant_idx").on(t.tenantId),
  ],
);

/** Sesiones en DB. Se guarda el hash del token, nunca el token. */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_staff_idx").on(t.staffId)],
);

/** Enlaces de recuperacion de contrasena (solo duenos). Se guarda el hash del token, nunca el token. Un solo uso. */
export const passwordResets = pgTable(
  "password_resets",
  {
    tokenHash: text("token_hash").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("password_resets_staff_idx").on(t.staffId)],
);

export type Staff = typeof staff.$inferSelect;
