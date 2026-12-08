import { createHash } from "node:crypto";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { getBrand, getLogo, getTenantIdBySlug } from "@/modules/tenants/service";
import { defaultLogoTile } from "@/modules/tenants/default-logo";

/**
 * Logo publico del negocio (lo usan la tarjeta web y Google Wallet, que lo descarga desde sus servidores).
 * Siempre devuelve una imagen: si el negocio no subio logo, el logo por defecto sobre un cuadro del color de su marca.
 */
export async function GET(req: Request, { params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  if (!(await rateLimit(`logo:${await clientIp()}`, 300, 60_000))) return new Response(null, { status: 429 });

  const tenantId = await getTenantIdBySlug(tenantSlug);
  if (!tenantId) return new Response(null, { status: 404 });

  const logo = await getLogo(tenantId);
  const body = logo ? logo.png : await defaultLogoTile((await getBrand(tenantId)).color, 256);
  const etag = `"${createHash("sha1").update(body).digest("hex")}"`;

  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });

  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": "image/png",
      // Se revalida con ETag: un cambio de logo se ve en minutos sin depender de la URL
      "cache-control": "public, max-age=300, must-revalidate",
      etag,
    },
  });
}
