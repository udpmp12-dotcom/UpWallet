import "server-only";
import sharp from "sharp";
import { MAX_STAMPS, MIN_STAMPS } from "@/lib/card-layout";
import { STRIP_H, STRIP_W, stripSvg } from "@/lib/strip-svg";
import { parseHex } from "@/modules/tenants/brand";
import { tidyLogo } from "./logo-clean";

// Imagenes propias de Google Wallet. El pase de Apple NO pasa por aqui (usa images.ts).

const LOGO_SIDE = 660; // programLogo: cuadrado de 660 px
const LOGO_BOX = 440; // Google lo recorta en circulo: el dibujo cabe en ~2/3 del lado (margen de ~15 %)
export const HERO_W = 1032;
export const HERO_H = 336;

/**
 * Logo de programa para Google: cuadrado de 660 px del color de la marca con el logo centrado y con margen. Google lo
 * muestra recortado en circulo, asi que un logo horizontal sin margen quedaria cortado.
 */
export async function googleLogoPng(logoPng: Buffer, brandColor: string): Promise<Buffer> {
  const [r, g, b] = parseHex(brandColor);
  const logo = await sharp(await tidyLogo(logoPng))
    .resize(LOGO_BOX, LOGO_BOX, { fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer();
  return sharp({ create: { width: LOGO_SIDE, height: LOGO_SIDE, channels: 3, background: { r, g, b } } })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toBuffer();
}

/**
 * Imagen grande del pase de Google: la cuadricula de visitas (la misma del strip de Apple) sobre el color de la marca,
 * en 1032 x 336. null si el programa no cabe en la cuadricula (mas de 12 casillas).
 */
export async function googleHeroPng(n: number, visits: number, textColor: string, brandColor: string, stamp?: string): Promise<Buffer | null> {
  if (!Number.isInteger(n) || n < MIN_STAMPS || n > MAX_STAMPS) return null;
  const [r, g, b] = parseHex(brandColor);
  const grid = await sharp(Buffer.from(stripSvg(n, visits, textColor, stamp)))
    .resize(Math.round((STRIP_W * HERO_H) / STRIP_H), HERO_H, { fit: "inside" })
    .png()
    .toBuffer();
  return sharp({ create: { width: HERO_W, height: HERO_H, channels: 3, background: { r, g, b } } })
    .composite([{ input: grid, gravity: "center" }])
    .png()
    .toBuffer();
}
