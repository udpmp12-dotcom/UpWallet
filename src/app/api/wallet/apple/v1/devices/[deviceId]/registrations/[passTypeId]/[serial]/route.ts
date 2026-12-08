import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { authorizeApplePass, registerDevice, unregisterDevice } from "@/modules/wallet/service";

type Ctx = { params: Promise<{ deviceId: string; passTypeId: string; serial: string }> };

const body = z.object({ pushToken: z.string().regex(/^[0-9a-fA-F]{16,200}$/) });
const deviceIdSchema = z.string().regex(/^[A-Za-z0-9._-]{8,128}$/);

/** Apple: el iPhone registra su pase para recibir actualizaciones. */
export async function POST(req: Request, { params }: Ctx) {
  const { deviceId, passTypeId, serial } = await params;
  if (!(await rateLimit(`apple-reg:${await clientIp()}`, 120, 60_000))) return new Response(null, { status: 429 });

  const auth = await authorizeApplePass(passTypeId, serial, req.headers.get("authorization"));
  if (!auth) return new Response(null, { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !deviceIdSchema.safeParse(deviceId).success) return new Response(null, { status: 400 });

  await registerDevice(auth.tenantId, auth.cardId, deviceId, parsed.data.pushToken);
  // 201 = registro nuevo, 200 = ya existia; Apple acepta ambos
  return new Response(null, { status: 201 });
}

/** Apple: el cliente quito el pase de su Wallet. */
export async function DELETE(req: Request, { params }: Ctx) {
  const { deviceId, passTypeId, serial } = await params;
  if (!(await rateLimit(`apple-reg:${await clientIp()}`, 120, 60_000))) return new Response(null, { status: 429 });

  const auth = await authorizeApplePass(passTypeId, serial, req.headers.get("authorization"));
  if (!auth) return new Response(null, { status: 401 });

  await unregisterDevice(auth.tenantId, auth.cardId, deviceId);
  return new Response(null, { status: 200 });
}
