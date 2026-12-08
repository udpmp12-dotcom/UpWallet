import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./client";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Ejecuta `fn` en una transaccion con `app.tenant_id` fijado.
 * Las politicas RLS de Postgres leen ese valor, asi cada query queda
 * limitada al negocio de la sesion aunque el codigo olvide un WHERE.
 * Todo acceso a tablas con tenant_id debe pasar por aqui.
 */
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // set_config(..., true) = local a la transaccion
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return fn(tx);
  });
}
