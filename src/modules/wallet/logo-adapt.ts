import "server-only";
import sharp from "sharp";
import { clearBackground, trimRaw } from "./logo-clean";

/** Rectangulo en fracciones (0 a 1) de la imagen: x, y = esquina superior izquierda. */
export type LogoBox = { x: number; y: number; w: number; h: number };

const PART_H = 256; // alto comun al que se llevan las piezas antes de pegarlas
const GAP_RATIO = 0.14; // separacion entre piezas, en fracciones del alto

/**
 * Reacomoda un logo en UNA fila horizontal (lo que mejor cabe en la caja de 160 x 50 pt de Apple Wallet):
 * quita el fondo blanco, recorta cada pieza indicada (ej. simbolo + nombre) y las pega lado a lado, del mismo alto y
 * en el orden dado. Lo que no esta en `parts` (una frase pequena, por ejemplo) se descarta.
 * No redibuja nada: son los mismos pixeles del logo original. Devuelve null si no hay piezas utilizables.
 */
export async function composeLogo(png: Buffer, parts: LogoBox[]): Promise<Buffer | null> {
  const raw = await clearBackground(png);
  const pieces: { buf: Buffer; w: number; h: number }[] = [];
  for (const b of parts) {
    const left = Math.max(0, Math.floor(b.x * raw.width));
    const top = Math.max(0, Math.floor(b.y * raw.height));
    const width = Math.min(raw.width - left, Math.ceil(b.w * raw.width));
    const height = Math.min(raw.height - top, Math.ceil(b.h * raw.height));
    if (width < 4 || height < 4) continue;
    const cropped = await sharp(raw.data, { raw: { width: raw.width, height: raw.height, channels: 4 } })
      .extract({ left, top, width, height })
      .raw()
      .toBuffer();
    const tight = await trimRaw({ data: cropped, width, height });
    if (!tight) continue;
    const scaled = await sharp(tight).resize({ height: PART_H }).png().toBuffer({ resolveWithObject: true });
    pieces.push({ buf: scaled.data, w: scaled.info.width, h: scaled.info.height });
  }
  if (pieces.length === 0) return null;

  const gap = Math.round(PART_H * GAP_RATIO);
  const total = pieces.reduce((n, p) => n + p.w, 0) + gap * (pieces.length - 1);
  let left = 0;
  const layers = pieces.map((p) => {
    const layer = { input: p.buf, left, top: 0 };
    left += p.w + gap;
    return layer;
  });
  return sharp({ create: { width: total, height: PART_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .png()
    .toBuffer();
}
