import "server-only";
import sharp from "sharp";

const NEAR_WHITE = 235; // canal >= 235 cuenta como blanco (el fondo de un JPG casi nunca es 255 exacto)

/**
 * Prepara el logo para el pase de Apple, donde la caja es de solo 160 x 50 pt:
 *  1. Si tiene fondo blanco opaco (cuadro blanco, tipico de un JPG), lo vuelve transparente. Solo el blanco conectado
 *     con el borde: el blanco de adentro del dibujo (letras, reflejos) se conserva.
 *  2. Recorta los margenes transparentes, para que el dibujo llene la caja y se vea lo mas grande posible.
 * Si algo sale raro (logo casi vacio) devuelve el original.
 */
export async function tidyLogo(png: Buffer): Promise<Buffer> {
  const raw = await clearBackground(png);
  const trimmed = await trimRaw(raw);
  return trimmed ?? png;
}

export type RawImage = { data: Buffer; width: number; height: number };

/** Quita el fondo blanco opaco (solo el conectado con el borde) sin recortar: las coordenadas siguen siendo las de la imagen original. */
export async function clearBackground(png: Buffer): Promise<RawImage> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const idx = (p: number) => p * 4;
  const white = (p: number) => data[idx(p)]! >= NEAR_WHITE && data[idx(p) + 1]! >= NEAR_WHITE && data[idx(p) + 2]! >= NEAR_WHITE;
  const opaque = (p: number) => data[idx(p) + 3]! >= 200;

  // Solo se quita el fondo si las 4 esquinas son blancas y opacas (un logo blanco sobre transparente se deja intacto)
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  if (corners.every((p) => opaque(p) && white(p))) {
    const seen = new Uint8Array(w * h);
    const stack: number[] = [];
    const push = (x: number, y: number) => {
      const p = y * w + x;
      if (!seen[p] && (data[idx(p) + 3]! < 8 || white(p))) {
        seen[p] = 1;
        stack.push(p);
      }
    };
    for (let x = 0; x < w; x++) {
      push(x, 0);
      push(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      push(0, y);
      push(w - 1, y);
    }
    while (stack.length > 0) {
      const p = stack.pop()!;
      data[idx(p) + 3] = 0;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) push(x - 1, y);
      if (x < w - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < h - 1) push(x, y + 1);
    }
  }

  return { data, width: w, height: h };
}

/** Recorta los margenes transparentes. Devuelve null si el dibujo es casi invisible. */
export async function trimRaw({ data, width: w, height: h }: RawImage): Promise<Buffer | null> {
  const idx = (p: number) => p * 4;
  // Caja del dibujo visible
  let x0 = w, x1 = -1, y0 = h, y1 = -1, visible = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[idx(y * w + x) + 3]! > 8) {
        visible++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (visible < w * h * 0.02 || x1 < x0 || y1 < y0) return null; // casi vacio: mejor el original

  return sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .png()
    .toBuffer();
}
