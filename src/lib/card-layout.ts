// Reparto de casillas de la tarjeta. Modulo puro: lo usan la tarjeta web y el strip de Apple para que no puedan diferir.
// Ver docs/CARD-TEMPLATE.md (2.4 y 2.5).

export const MIN_STAMPS = 2;
export const MAX_STAMPS = 12; // hasta 12: cuadricula de 6 columnas x 2 filas. Mas de 12 seria una barra de progreso
export const PER_ROW = 6;

/** Casillas por fila: filas = ceil(N/6), por fila = ceil(N/filas), la ultima lleva el resto. Cada fila se centra al dibujar. */
export function rowSizes(n: number): number[] {
  if (!Number.isInteger(n) || n < MIN_STAMPS || n > MAX_STAMPS) throw new RangeError(`Casillas fuera de rango: ${n}`);
  const rows = Math.ceil(n / PER_ROW);
  const per = Math.ceil(n / rows);
  const sizes: number[] = [];
  let left = n;
  for (let r = 0; r < rows; r++) {
    const k = Math.min(per, left);
    sizes.push(k);
    left -= k;
  }
  return sizes;
}

export type TileState = "lleno" | "vacio" | "premio-pendiente" | "premio-disponible";

/** Estado de la casilla `i` (0 a N-1) con `v` visitas: la ultima casilla es el premio. */
export function tileState(i: number, n: number, v: number): TileState {
  if (i < n - 1) return i < v ? "lleno" : "vacio";
  return v >= n ? "premio-disponible" : "premio-pendiente";
}

/** Textos fijos de la tarjeta. Al cliente siempre se le dice "visitas". */
export const CARD_TEXT = {
  visits: "Visitas",
  client: "Cliente",
  qrHint: "Sube el brillo",
  ready: "Premio listo para canjear",
  missing: (n: number) => (n === 1 ? "Te falta 1 visita" : `Te faltan ${n} visitas`),
} as const;

/** Tamaño del modulo del QR a pantalla completa: entero, simbolo <= 90 % del ancho y >= 3 modulos de margen por lado. */
export function qrModulePx(screenWidth: number, modules: number): number {
  let m = Math.max(1, Math.floor((0.9 * screenWidth) / modules));
  while (m > 1 && (screenWidth - modules * m) / (2 * m) < 3) m--;
  return m;
}
