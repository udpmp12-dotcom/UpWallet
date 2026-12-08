import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { getCardByToken } from "@/modules/customers/service";
import { getTenantIdBySlug } from "@/modules/tenants/service";
import { applePassFile } from "@/modules/wallet/service";

/** Descarga del .pkpass por el cliente. Su credencial es el token del enlace de su tarjeta. */
export async function GET(_req: Request, { params }: { params: Promise<{ tenantSlug: string; token: string }> }) {
  const { tenantSlug, token } = await params;
  if (!(await rateLimit(`pkpass:${await clientIp()}`, 30, 60_000))) return new Response(null, { status: 429 });
  if (token.length < 20 || token.length > 100) return new Response(null, { status: 404 });

  const tenantId = await getTenantIdBySlug(tenantSlug);
  const card = tenantId ? await getCardByToken(tenantId, token) : null;
  if (!tenantId || !card) return new Response(null, { status: 404 });

  const file = await applePassFile(tenantId, card.cardId);
  if (!file) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(file.buffer), {
    headers: {
      "content-type": "application/vnd.apple.pkpass",
      "content-disposition": 'attachment; filename="tarjeta.pkpass"',
      "cache-control": "no-store",
    },
  });
}
