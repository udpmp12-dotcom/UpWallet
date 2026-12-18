import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { googleHeroImage } from "@/modules/wallet/service";

/**
 * Imagen grande del pase de Google Wallet (cuadricula de visitas). Google la descarga desde sus servidores, por eso es
 * publica; el id de la tarjeta es un UUID aleatorio y la imagen solo muestra casillas llenas y vacias.
 * La URL lleva ?v=... (visitas, color) para que Google no reutilice una copia vieja.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ tenantSlug: string; cardId: string }> }) {
  const { tenantSlug, cardId } = await params;
  if (!(await rateLimit(`g-hero:${await clientIp()}`, 300, 60_000))) return new Response(null, { status: 429 });

  const png = await googleHeroImage(tenantSlug, cardId);
  if (!png) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=300, must-revalidate" },
  });
}
