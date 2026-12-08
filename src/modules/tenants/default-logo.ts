import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { parseHex, textColorFor } from "./brand";

// Logo por defecto de los negocios que no subieron el suyo: public/default-logo.png, una silueta blanca con fondo
// transparente (732 x 358). La tarjeta web la pinta con CSS (mask) y aqui se tiñe para los pases de Wallet.
export const DEFAULT_LOGO_RATIO = 732 / 358;

let mask: Promise<Buffer> | undefined;
const loadMask = () => (mask ??= readFile(join(process.cwd(), "public", "default-logo.png")));

/** El logo por defecto del color del texto del pase (blanco o negro segun el color de marca), fondo transparente. */
export async function defaultLogoPng(brandColor: string): Promise<Buffer> {
  const [r, g, b] = parseHex(textColorFor(brandColor));
  const m = await loadMask();
  const { width = 732, height = 358 } = await sharp(m).metadata();
  return sharp({ create: { width, height, channels: 4, background: { r, g, b, alpha: 1 } } })
    .composite([{ input: m, blend: "dest-in" }])
    .png()
    .toBuffer();
}

/** Cuadro del color de marca con el logo por defecto al centro (icono de Apple y logo de Google, que no admiten transparencia/formas). */
export async function defaultLogoTile(brandColor: string, size: number): Promise<Buffer> {
  const [r, g, b] = parseHex(brandColor);
  const art = await sharp(await defaultLogoPng(brandColor))
    .resize(Math.round(size * 0.7), Math.round(size * 0.7), { fit: "inside" })
    .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background: { r, g, b } } })
    .composite([{ input: art, gravity: "centre" }])
    .png()
    .toBuffer();
}
