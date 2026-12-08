// Funciones puras para pintar las metricas (sin base de datos ni framework): comparaciones y geometria de la grafica.

export type Change = { kind: "up" | "down" | "flat" | "new"; pct: number };

/** Cambio frente al periodo anterior. Si antes habia 0 y ahora hay algo no existe un porcentaje: se marca "new". */
export function percentChange(current: number, previous: number): Change {
  if (current === previous) return { kind: "flat", pct: 0 };
  if (previous === 0) return { kind: "new", pct: 0 };
  const pct = Math.round((Math.abs(current - previous) / previous) * 100);
  return { kind: current > previous ? "up" : "down", pct };
}

/** Eje vertical con 4 intervalos de un paso "redondo" (1, 2, 5 x 10^k) que cubre el maximo. Devuelve los valores de abajo hacia arriba. */
export function axisTicks(max: number): number[] {
  const raw = Math.max(4, max) / 4; // son conteos: el paso minimo es 1
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow) as number;
  return [0, 1, 2, 3, 4].map((i) => i * step);
}

/** Curva y area en un lienzo 100x100 (x: 0..100 parejo, y: 100 = abajo). Con un solo dato queda una linea horizontal. */
export function chartPaths(values: number[], top: number): { line: string; area: string } {
  const y = (v: number) => (100 - (Math.max(0, v) / Math.max(1, top)) * 100).toFixed(2);
  const pts = values.length === 1 ? [[0, y(values[0]!)], [100, y(values[0]!)]] : values.map((v, i) => [((i / (values.length - 1)) * 100).toFixed(2), y(v)]);
  const line = pts.map(([x, yy], i) => `${i ? "L" : "M"}${x},${yy}`).join(" ");
  return { line, area: `${line} L${pts.at(-1)![0]},100 L${pts[0]![0]},100 Z` };
}

/** Indices de las etiquetas del eje horizontal: primero, ultimo y algunos intermedios parejos. */
export function labelIndexes(length: number, count = 5): number[] {
  if (length <= count) return Array.from({ length }, (_, i) => i);
  return Array.from({ length: count }, (_, i) => Math.round((i * (length - 1)) / (count - 1)));
}

export const CUSTOMER_FILTERS = ["all", "ready", "inactive"] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];

export const parseCustomerFilter = (v: unknown): CustomerFilter => {
  const s = Array.isArray(v) ? v[0] : v;
  return (CUSTOMER_FILTERS as readonly unknown[]).includes(s) ? (s as CustomerFilter) : "all";
};

/** Pagina >= 1; cualquier cosa rara cae a la primera. */
export const parsePage = (v: unknown): number => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
};

/** Telefonos de 10 digitos como "55 5012 3456"; cualquier otro largo se deja tal cual (solo hay digitos guardados). */
export const formatPhone = (digits: string): string =>
  /^\d{10}$/.test(digits) ? `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}` : digits;

/** Escapa % _ \ para usar el texto de busqueda dentro de un LIKE como texto literal. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);
