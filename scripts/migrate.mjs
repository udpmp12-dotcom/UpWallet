// Migraciones de produccion. Corre como un trabajo aparte (no dentro de la app) con el rol DUENO de las tablas.
//
//   DATABASE_MIGRATION_URL  (obligatoria) rol dueno de las tablas; nunca el de la app
//   APP_DB_PASSWORD         (opcional)    si se define, habilita el login de app_user con esa contrasena
//
// Usa el migrador de drizzle-orm (no drizzle-kit): falla con un error claro y codigo de salida distinto de 0.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_MIGRATION_URL;
if (!url) {
  console.error("Falta DATABASE_MIGRATION_URL");
  process.exit(1);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await migrate(drizzle(sql), { migrationsFolder: process.env.MIGRATIONS_DIR ?? "./drizzle/migrations" });
  console.log("Migraciones aplicadas");

  const password = process.env.APP_DB_PASSWORD;
  if (password) {
    // format(%L) escapa el literal: la contrasena no puede romper la sentencia
    const [{ stmt }] = await sql`select format('ALTER ROLE app_user LOGIN PASSWORD %L', ${password}::text) as stmt`;
    await sql.unsafe(stmt);
    console.log("Login de app_user habilitado");
  }
} catch (e) {
  console.error("La migracion fallo:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await sql.end();
}
