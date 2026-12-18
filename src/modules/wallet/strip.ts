import "server-only";
import sharp from "sharp";
import { MAX_STAMPS, MIN_STAMPS } from "@/lib/card-layout";
import { STRIP_H as H, STRIP_W as W, stripSvg } from "@/lib/strip-svg";

// Strip de Apple Wallet en PNG (el dibujo vive en lib/strip-svg.ts). Tres resoluciones: 375, 750 y 1125 px de ancho.
export { stripSvg };

const SIZES: [string, number][] = [["strip.png", 375], ["strip@2x.png", 750], ["strip@3x.png", 1125]];

/** Archivos strip.png, strip@2x.png y strip@3x.png, o null si el programa no cabe en la cuadricula (mas de 12 casillas). */
export async function stripImages(n: number, v: number, fg: string, stamp?: string): Promise<Record<string, Buffer> | null> {
  if (!Number.isInteger(n) || n < MIN_STAMPS || n > MAX_STAMPS) return null;
  const base = await sharp(Buffer.from(stripSvg(n, v, fg, stamp))).png().toBuffer();
  const files: Record<string, Buffer> = {};
  for (const [name, width] of SIZES) {
    files[name] = width === W ? base : await sharp(base).resize(width, Math.round((H * width) / W)).png().toBuffer();
  }
  return files;
}
