import { createHash } from "node:crypto";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { getBrand, getLogo, getTenantIdBySlug } from "@/modules/tenants/service";
import { defaultLogoTile } from "@/modules/tenants/default-logo";
import { googleLogoPng } from "@/modules/wallet/google-images";
import { tidyLogo } from "@/modules/wallet/logo-clean";

/**
 * Logo publico del negocio (lo usan la tarjeta web y Google Wallet, que lo descarga desde sus servidores).
 * Con `?wallet=1` devuelve el logo ya limpiado como lo recibe el pase de Apple (sin fondo blanco ni margenes): lo usa la vista previa del dueno.
 * Con `?g=1` devuelve el logo cuadrado con margen que pide Google (lo recorta en circulo); solo lo usa Google Wallet.
 * Siempre devuelve una imagen: si el negocio no subio logo, el logo por defecto sobre un cuadro del color de su marca.
 */
export async function GET(req: Request, { params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  if (!(await rateLimit(`logo:${await clientIp()}`, 300, 60_000))) return new Response(null, { status: 429 });

  const tenantId = await getTenantIdBySlug(tenantSlug);
  if (!tenantId) return new Response(null, { status: 404 });

  const logo = await getLogo(tenantId);
  const query = new URL(req.url).searchParams;
  const wallet = query.get("wallet") === "1";
  const google = query.get("g") === "1";
  const body = logo
    ? google
      ? await googleLogoPng(logo.png, (await getBrand(tenantId)).color)
      : wallet
        ? await tidyLogo(logo.png)
        : logo.png
    : await defaultLogoTile((await getBrand(tenantId)).color, 256);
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
