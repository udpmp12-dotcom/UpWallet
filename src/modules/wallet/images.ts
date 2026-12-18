import "server-only";
import sharp from "sharp";
import { LOGO_SCALE_MAX, parseHex } from "@/modules/tenants/brand";
import { defaultLogoPng, defaultLogoTile } from "@/modules/tenants/default-logo";
import { tidyLogo } from "./logo-clean";
import { stripImages } from "./strip";

const ICONS: [string, number][] = [["icon.png", 29], ["icon@2x.png", 58], ["icon@3x.png", 87]];
const LOGOS: [string, number, number][] = [["logo.png", 160, 50], ["logo@2x.png", 320, 100], ["logo@3x.png", 480, 150]];

/**
 * Imagenes que exige un .pkpass a partir del logo del negocio (PNG ya normalizado) y su color.
 * Los iconos van sobre el color de marca (opacos); el logo conserva su transparencia.
 * Sin logo propio: el logo por defecto (tenants/default-logo.ts),.
 * `logoScale` (% de la caja de 160 x 50 pt) achica el logo: Wallet lo muestra del tamano de la imagen, nunca mas grande que la caja.
 * `stamps` dibuja la cuadricula de visitas en el strip (PNG transparente sobre el color del pase); sin ella, no hay strip.
 */
export async function appleImages(
  logoPng: Buffer | null,
  brandColor: string,
  stamps?: { required: number; balance: number; textColor: string; stamp?: string },
  logoScale: number = LOGO_SCALE_MAX,
): Promise<Record<string, Buffer>> {
  const [r, g, b] = parseHex(brandColor);
  const files: Record<string, Buffer> = {};
  // Logo propio: sin fondo blanco y sin margenes, para que llene la caja de 160 x 50 pt
  const tidy = logoPng ? await tidyLogo(logoPng) : null;

  for (const [name, size] of ICONS) {
    files[name] = tidy
      ? await sharp(tidy)
          .resize(size, size, { fit: "contain", background: { r, g, b, alpha: 1 } })
          .flatten({ background: { r, g, b } })
          .png()
          .toBuffer()
      : await defaultLogoTile(brandColor, size);
  }
  // Sin logo propio va el logo por defecto (ya del color del texto del pase)
  const logo = tidy ?? (await defaultLogoPng(brandColor));
  for (const [name, w, h] of LOGOS) {
    files[name] = await sharp(logo).resize(Math.round((w * logoScale) / LOGO_SCALE_MAX), Math.round((h * logoScale) / LOGO_SCALE_MAX), { fit: "inside", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  }
  const strip = stamps ? await stripImages(stamps.required, stamps.balance, stamps.textColor, stamps.stamp) : null;
  if (strip) Object.assign(files, strip);
  return files;
}
