import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { appleConfig } from "@/modules/wallet/config";
import { listUpdatedSerials } from "@/modules/wallet/service";

type Ctx = { params: Promise<{ deviceId: string; passTypeId: string }> };

/**
 * Apple: "que pases de este dispositivo cambiaron desde la etiqueta X". La llamada no lleva token por pase;
 * el deviceId es un identificador aleatorio que solo conoce ese iPhone y la respuesta son solo ids y una fecha.
 */
export async function GET(req: Request, { params }: Ctx) {
  const { deviceId, passTypeId } = await params;
  const cfg = appleConfig();
  if (!cfg || passTypeId !== cfg.passTypeId) return new Response(null, { status: 404 });
  if (!(await rateLimit(`apple-list:${await clientIp()}`, 120, 60_000))) return new Response(null, { status: 429 });
  if (!/^[A-Za-z0-9._-]{8,128}$/.test(deviceId)) return new Response(null, { status: 400 });

  const sinceParam = new URL(req.url).searchParams.get("passesUpdatedSince");
  const since = sinceParam ? new Date(sinceParam) : null;
  if (since && Number.isNaN(since.getTime())) return new Response(null, { status: 400 });

  const result = await listUpdatedSerials(deviceId, since);
  return result ? Response.json(result) : new Response(null, { status: 204 });
}
