import { z } from "zod";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";

const body = z.object({ logs: z.array(z.string().max(500)).max(20) });

/** Apple: el iPhone reporta errores al procesar el pase. Sin autenticacion por diseno, asi que se limita y se acota. */
export async function POST(req: Request) {
  if (!(await rateLimit(`apple-log:${await clientIp()}`, 30, 60_000))) return new Response(null, { status: 429 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  logger.warn("apple wallet: log del dispositivo", { entries: parsed.data.logs });
  return new Response(null, { status: 200 });
}
