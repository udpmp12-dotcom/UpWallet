import { STRIP_PIECES } from "@/lib/card-art";
import { rowSizes, tileState } from "@/lib/card-layout";
import { DEFAULT_STAMP, stampOf } from "@/lib/stamps";

// Dibujo del strip de Apple Wallet: 375 x 144 pt, a 1125 x 432 (@3x). Fondo transparente (hereda el backgroundColor del
// pase), sin texto: solo casillas e iconos vectoriales. Modulo puro: lo usan el servidor (PNG del pase) y la vista previa
// del dueno, para que lo que se ve sea lo que llega a Wallet. Ver docs/CARD-TEMPLATE.md (2.3).
//
// Las casillas se agrandan para llenar el strip (cuanto menos "aire", mas compacto se ve el pase en Wallet): el diametro
// depende de la fila mas ancha y del numero de filas. Las piezas (card-art) estan dibujadas a 137 px y se escalan.
export const STRIP_W = 1125;
export const STRIP_H = 432;
const BASE = 137; // diametro con el que estan dibujadas las piezas
const GAP = 18;
const SAFE = 84; // Apple puede recortar ~82 px por lado si reescala el strip
const MARGIN = 36;
const RING = 10; // el aro del premio disponible sobresale ~8 px (a escala 1) de la casilla
const MAX_TWO_ROWS = 171;
const MAX_ONE_ROW = 220;

/** Diametro de casilla para un reparto de filas: lo mas grande que cabe en ancho y alto. */
export function stampSize(rows: number[]): number {
  const kmax = Math.max(...rows);
  const byWidth = Math.floor((STRIP_W - 2 * SAFE - 2 * RING - (kmax - 1) * GAP) / kmax);
  const cap = rows.length === 2 ? Math.min(MAX_TWO_ROWS, Math.floor((STRIP_H - 2 * MARGIN - GAP) / 2)) : MAX_ONE_ROW;
  return Math.min(byWidth, cap);
}

/** SVG del strip para `n` casillas y `v` visitas. `fg` = color del texto del pase (#RRGGBB). `stamp` = el sello de las casillas llenas. */
export function stripSvg(n: number, v: number, fg: string, stamp: string = DEFAULT_STAMP): string {
  const rows = rowSizes(n);
  const visits = Math.max(0, Math.min(v, n));
  const D = stampSize(rows);
  const scale = D / BASE;
  const defs = Object.entries({ ...STRIP_PIECES, lleno: stampOf(stamp).strip })
    .map(([id, markup]) => `<g id="${id}">${markup.replaceAll("{{fg}}", fg)}</g>`)
    .join("");
  const blockH = rows.length * D + (rows.length - 1) * GAP;
  const y0 = Math.floor((STRIP_H - blockH) / 2);
  let i = 0;
  let uses = "";
  rows.forEach((k, r) => {
    const x0 = Math.floor((STRIP_W - (k * D + (k - 1) * GAP)) / 2);
    const y = y0 + r * (D + GAP);
    for (let c = 0; c < k; c++, i++) {
      uses += `<use href="#${tileState(i, n, visits)}" transform="translate(${x0 + c * (D + GAP)} ${y}) scale(${scale.toFixed(4)})"/>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${STRIP_W}" height="${STRIP_H}" viewBox="0 0 ${STRIP_W} ${STRIP_H}"><defs>${defs}</defs>${uses}</svg>`;
}
