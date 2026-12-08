import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";

// Reutiliza la conexion entre recargas en desarrollo
const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };

const client = globalForDb.pg ?? postgres(env.DATABASE_URL, {
      max: 10,
      // Los poolers en modo transaccion (Neon, Supabase) pueden repartir las sentencias preparadas entre conexiones distintas
      prepare: false,
    });
if (env.NODE_ENV !== "production") globalForDb.pg = client;

export const db = drizzle(client);
export type Db = typeof db;
