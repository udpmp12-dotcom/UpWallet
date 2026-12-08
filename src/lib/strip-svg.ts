import { STRIP_PIECES } from "@/lib/card-art";
import { rowSizes, tileState } from "@/lib/card-layout";

// Dibujo del strip de Apple Wallet: 375 x 123 pt, a 1125 x 369 (@3x). Fondo transparente (hereda el backgroundColor del
// pase), sin texto: solo casillas e iconos vectoriales. Modulo puro: lo usan el servidor (PNG del pase) y la vista previa
// del dueno, para que lo que se ve sea lo que llega a Wallet. Ver docs/CARD-TEMPLATE.md (2.3).
export const STRIP_W = 1125;
export const STRIP_H = 369;
const D = 137; // diametro de casilla
const GAP = 15;
const TWO_ROWS_Y = [40, 192] as const;

/** SVG del strip para `n` casillas y `v` visitas. `fg` = color del texto del pase (#RRGGBB). */
export function stripSvg(n: number, v: number, fg: string): string {
  const rows = rowSizes(n);
  const visits = Math.max(0, Math.min(v, n));
  const defs = Object.entries(STRIP_PIECES)
    .map(([id, markup]) => `<g id="${id}">${markup.replaceAll("{{fg}}", fg)}</g>`)
    .join("");
  let i = 0;
  let uses = "";
  rows.forEach((k, r) => {
    const x0 = (STRIP_W - (k * D + (k - 1) * GAP)) / 2; // 1125 es impar y el ancho de fila tambien: x0 siempre es entero
    const y = rows.length === 2 ? TWO_ROWS_Y[r]! : (STRIP_H - D) / 2;
    for (let c = 0; c < k; c++, i++) uses += `<use href="#${tileState(i, n, visits)}" x="${x0 + c * (D + GAP)}" y="${y}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${STRIP_W}" height="${STRIP_H}" viewBox="0 0 ${STRIP_W} ${STRIP_H}"><defs>${defs}</defs>${uses}</svg>`;
}
