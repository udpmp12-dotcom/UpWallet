import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { logger } from "@/lib/logger";

// Nunca se evalua en el build ni se cachea: refleja el estado real en cada llamada
export const dynamic = "force-dynamic";

/**
 * Salud para balanceadores y orquestadores. Comprueba que la base responde Y que la app NO esta conectada
 * con un rol que se salte RLS (superusuario, BYPASSRLS o dueno de las tablas): ese error de configuracion
 * desactivaria en silencio el aislamiento entre negocios, asi que la instancia se marca como no saludable.
 * La respuesta nunca explica el motivo (es publica); el detalle queda en el log.
 */
export async function GET() {
  try {
    const rows = (await db.execute(sql`
      select
        coalesce((select rolsuper or rolbypassrls from pg_roles where rolname = current_user), true) as bypasses_rls,
        coalesce((select tableowner = current_user from pg_tables where schemaname = 'public' and tablename = 'tenants'), false) as owns_tables
    `)) as unknown as { bypasses_rls: boolean; owns_tables: boolean }[];
    const r = rows[0];
    if (!r || r.bypasses_rls || r.owns_tables) {
      logger.error("health: la app esta conectada con un rol que se salta RLS (usar app_user en DATABASE_URL)");
      return Response.json({ status: "error" }, { status: 503 });
    }
    return Response.json({ status: "ok" });
  } catch (e) {
    logger.error("health: la base de datos no responde", { error: String(e) });
    return Response.json({ status: "error" }, { status: 503 });
  }
}
