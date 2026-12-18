import { STAR_PATH, STRIP_PIECES } from "@/lib/card-art";
import { GENERATED_STAMPS } from "@/lib/stamp-art";

/**
 * Sellos que el negocio puede elegir para sus casillas llenas. Modulo puro (lo usan la tarjeta web, el strip de Apple y el
 * editor). `path`: el dibujo, para pintarlo en una casilla de `size` x el diametro de la casilla (viewBox 0 0 100 100).
 * `strip`: la casilla llena del strip de Apple (137 px). La estrella es el sello de siempre: las tarjetas existentes no cambian.
 */
export type StampId = "estrella" | (typeof GENERATED_STAMPS)[number]["id"];
export type Stamp = { id: StampId; name: string; path: string; size: number; strip: string };

export const DEFAULT_STAMP: StampId = "estrella";

const ESTRELLA: Stamp = { id: "estrella", name: "Estrella", path: STAR_PATH, size: 0.6, strip: STRIP_PIECES.lleno };

export const STAMP_LIST: readonly Stamp[] = [ESTRELLA, ...GENERATED_STAMPS.map((s) => ({ ...s, size: 1 }))];
export const STAMP_IDS = STAMP_LIST.map((s) => s.id) as [StampId, ...StampId[]];

/** El sello de un id guardado; si ya no existe (o falta), la estrella. */
export const stampOf = (id?: string | null): Stamp => STAMP_LIST.find((s) => s.id === id) ?? ESTRELLA;
