import "server-only";
import { headers } from "next/headers";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

// Ventana fija. Con Upstash/Redis configurado el contador es compartido por todas las replicas; sin el, vive en
// memoria (vale para una sola instancia). Si Redis falla, se degrada al contador local en vez de dejar la app sin
// proteccion ni tumbarla: los limites se multiplican por replica mientras dure la caida, y se registra.
const hits = new Map<string, { count: number; resetAt: number }>();

function memoryLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);

  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

const REDIS_TIMEOUT_MS = 750;
const REDIS_COOLDOWN_MS = 10_000; // tras un fallo no se reintenta Redis durante este tiempo (evita sumar latencia a cada peticion)
let redisDownUntil = 0;

/** INCR + PEXPIRE NX en una sola ida: la ventana empieza en el primer golpe y nunca se extiende. */
async function redisLimit(url: string, token: string, key: string, limit: number, windowMs: number): Promise<boolean> {
  const k = `lc:rl:${key}`;
  const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify([
      ["INCR", k],
      ["PEXPIRE", k, String(windowMs), "NX"],
    ]),
    cache: "no-store",
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`redis http ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  const count = out[0]?.result;
  if (typeof count !== "number" || out[0]?.error) throw new Error("redis respuesta invalida");
  return count <= limit;
}

/** true si la peticion esta dentro del limite. */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || Date.now() < redisDownUntil) return memoryLimit(key, limit, windowMs);

  try {
    return await redisLimit(url, token, key, limit, windowMs);
  } catch (e) {
    redisDownUntil = Date.now() + REDIS_COOLDOWN_MS;
    logger.error("rate limit: Redis no disponible, usando contador local", { error: String(e) });
    return memoryLimit(key, limit, windowMs);
  }
}

/**
 * IP del cliente. x-forwarded-for solo es confiable detras de un proxy propio (Vercel, Cloudflare...);
 * si la app queda expuesta directo, un atacante puede falsearlo.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
