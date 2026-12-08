// Regenera src/lib/card-art.ts a partir de los SVG de docs/card-template/ (sello-lleno, premio, insignia y strip).
// Uso: node scripts/build-card-art.mjs
import { readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../docs/card-template/", import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), "utf8");
const pathOf = (f) => {
  const m = read(f).match(/<path[^>]*\sd="([^"]+)"/);
  if (!m) throw new Error(`${f}: no tiene <path d="...">`);
  return m[1];
};

const defs = read("strip.svg").match(/<defs>([\s\S]*?)<\/defs>/)?.[1] ?? "";
const pieces = {};
for (const m of defs.matchAll(/<g id="([a-z-]+)">([\s\S]*?)<\/g>/g)) {
  pieces[m[1]] = m[2].replace(/<!--[\s\S]*?-->/g, "").trim().replace(/\s+/g, " ").replaceAll("#FFF6E8", "{{fg}}");
}
const expected = ["lleno", "vacio", "premio-pendiente", "premio-disponible"];
if (expected.some((k) => !pieces[k]) || Object.keys(pieces).length !== expected.length) throw new Error(`strip.svg debe definir exactamente: ${expected.join(", ")}`);

const out = `// Arte de la plantilla de tarjeta (fuente: docs/card-template/*.svg, sin metadatos). Generado a partir de los SVG del
// diseno con \`node scripts/build-card-art.mjs\`: no editar a mano. Un solo color: los trazos se pintan con el color que se les pase.

/** Estrella de 8 puntas (viewBox 0 0 100 100). */
export const STAR_PATH =
  "${pathOf("sello-lleno.svg")}";

/** Regalo (viewBox 0 0 100 100). */
export const GIFT_PATH =
  "${pathOf("premio.svg")}";

/** Insignia por defecto, para negocios sin logo (viewBox 0 0 200 200). */
export const BADGE_PATH =
  "${pathOf("insignia.svg")}";

/**
 * Casillas del strip de Apple, cada una de 137 x 137 con origen en (0,0). \`{{fg}}\` se sustituye por el color del texto.
 * El sello y el regalo de las casillas llenas son recortes transparentes: dejan ver el fondo del pase.
 */
export const STRIP_PIECES = ${JSON.stringify(pieces, null, 2)} as const;
`;
writeFileSync(new URL("../src/lib/card-art.ts", import.meta.url), out);
console.log("src/lib/card-art.ts regenerado");
