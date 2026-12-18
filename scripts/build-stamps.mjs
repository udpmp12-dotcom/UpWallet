// Regenera src/lib/stamp-art.ts a partir de los SVG de docs/stamps/ (los sellos que el negocio puede elegir).
// Uso: node scripts/build-stamps.mjs
//
// Cada SVG del diseno es un circulo blanco (la casilla) con un dibujo negro encima, en un lienzo de 100 x 100. La app ya
// dibuja su propia casilla, asi que aqui solo se extrae el DIBUJO, se hornea en un solo contorno de relleno (rects, circulos
// y trazos pasan a `path`) y se reescala al "espacio de casilla": 100 = diametro de la casilla. Asi sirve igual para la
// tarjeta web (un icono del tamano de la casilla) y para el strip de Apple (pieza de 137 px, recorte transparente).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const dir = new URL("../docs/stamps/", import.meta.url);
const NAMES = { nova: "Nova", diamante: "Diamante", modulo: "Módulo", delta: "Delta", bloque: "Bloque", punto: "Punto", destello: "Destello", hexa: "Hexa", axis: "Axis", flora: "Flora" };
// Ajuste optico (en el lienzo de 100): el centro de masa de un triangulo queda mas abajo que el centro de su caja, y asi se ve
// "caido". Se sube para que el peso visual quede en el centro de la casilla (medido con el centroide de los pixeles).
const OPTICAL = { delta: [0, -4.8] };
const r2 = (n) => String(Math.round(n * 100) / 100);
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

// ---------- geometria ----------
const circlePath = (cx, cy, r) => `M${r2(cx - r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx + r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx - r)} ${r2(cy)}Z`;

/** Rectangulo redondeado (con giro opcional alrededor de su centro) como contorno de rectas y arcos. */
function rectPath({ x, y, w, h, r = 0, rotate = 0, cx = 50, cy = 50 }) {
  const a = (rotate * Math.PI) / 180;
  const P = (px, py) => {
    const dx = px - cx, dy = py - cy;
    return `${r2(cx + dx * Math.cos(a) - dy * Math.sin(a))} ${r2(cy + dx * Math.sin(a) + dy * Math.cos(a))}`;
  };
  const arc = (px, py) => `A${r2(r)} ${r2(r)} 0 0 1 ${P(px, py)}`;
  if (!r) return `M${P(x, y)}L${P(x + w, y)}L${P(x + w, y + h)}L${P(x, y + h)}Z`;
  return `M${P(x + r, y)}L${P(x + w - r, y)}${arc(x + w, y + r)}L${P(x + w, y + h - r)}${arc(x + w - r, y + h)}L${P(x + r, y + h)}${arc(x, y + h - r)}L${P(x, y + r)}${arc(x + r, y)}Z`;
}

/** Contorno de un poligono engrosado `d` hacia afuera con uniones redondas (lo que hace un trazo de ancho 2d). */
function offsetPolygon(pts, d) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1];
  const s = Math.sign(area);
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const norm = (e) => [s * e[1], -s * e[0]];
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], e1 = dir(pts[(i + n - 1) % n], p), e2 = dir(p, pts[(i + 1) % n]);
    const n1 = norm(e1), n2 = norm(e2);
    const a = [p[0] + d * n1[0], p[1] + d * n1[1]], b = [p[0] + d * n2[0], p[1] + d * n2[1]];
    const cross = e1[0] * e2[1] - e1[1] * e2[0];
    if (cross * s > 0) out.push(["L", a], ["A", b, s > 0 ? 1 : 0]); // vertice convexo: arco redondo
    else {
      // concavo: las dos rectas desplazadas se cruzan en un punto
      const den = e1[0] * e2[1] - e1[1] * e2[0];
      const t = ((b[0] - a[0]) * e2[1] - (b[1] - a[1]) * e2[0]) / den;
      out.push(["L", [a[0] + t * e1[0], a[1] + t * e1[1]]]);
    }
  }
  let dstr = "";
  out.forEach((o, i) => {
    const pt = `${r2(o[1][0])} ${r2(o[1][1])}`;
    dstr += i === 0 ? `M${pt}` : o[0] === "A" ? `A${r2(d)} ${r2(d)} 0 0 ${o[2]} ${pt}` : `L${pt}`;
  });
  return dstr + "Z";
}

// ---------- trazos de path: solo comandos absolutos (lo que usan los sellos) ----------
const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, A: 7, Z: 0 };
function parsePath(d) {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const cmds = [];
  for (let i = 0; i < toks.length; ) {
    const c = toks[i++];
    if (!(c in ARGS)) throw new Error(`comando de path no soportado: "${c}" (solo absolutos M L H V C Q A Z)`);
    if (c === "Z") { cmds.push({ c, a: [] }); continue; }
    do {
      const a = toks.slice(i, i + ARGS[c]).map(Number);
      if (a.length < ARGS[c] || a.some(Number.isNaN)) throw new Error(`path mal formado cerca de "${c}"`);
      cmds.push({ c: c === "M" && cmds.some((k) => k.c === "M" && k.rep) ? "L" : c, a });
      i += ARGS[c];
    } while (i < toks.length && !(toks[i] in ARGS));
  }
  return cmds;
}
/** x' = x*s + tx, y' = y*s + ty (escala uniforme: los arcos conservan su forma). */
function mapPath(cmds, s, tx, ty) {
  return cmds
    .map(({ c, a }) => {
      if (c === "Z") return "Z";
      const v = a.slice();
      if (c === "H") v[0] = v[0] * s + tx;
      else if (c === "V") v[0] = v[0] * s + ty;
      else if (c === "A") { v[0] *= s; v[1] *= s; v[5] = v[5] * s + tx; v[6] = v[6] * s + ty; }
      else for (let i = 0; i < v.length; i += 2) { v[i] = v[i] * s + tx; v[i + 1] = v[i + 1] * s + ty; }
      return c + v.map(r2).join(" ");
    })
    .join("");
}

// ---------- lectura de cada SVG ----------
/** Devuelve el dibujo (sin el circulo de fondo) como `d` en el lienzo original de 100 x 100. */
export function glyphOf(svg, file) {
  if (/<(script|image|text|use|filter|foreignObject|linearGradient|radialGradient)\b|\son\w+=|href=/i.test(svg)) throw new Error(`${file}: contiene elementos no permitidos`);
  if (!/viewBox="0 0 100 100"/.test(svg)) throw new Error(`${file}: el viewBox debe ser 0 0 100 100`);
  const shapes = [...svg.matchAll(/<(path|rect|circle)\b[^>]*>/g)].map((m) => m[0]);
  const glyphs = shapes.filter((t) => !(t.startsWith("<circle") && attr(t, "r") === "48" && /^#fff(fff)?$/i.test(attr(t, "fill") ?? "")));
  if (shapes.length - glyphs.length !== 1 || glyphs.length !== 1) throw new Error(`${file}: se espera 1 circulo de fondo (r=48, blanco) y 1 dibujo`);
  const t = glyphs[0];
  if (!/^#0{3}(0{3})?$/i.test(attr(t, "fill") ?? "")) throw new Error(`${file}: el dibujo debe ser negro y de un solo color`);
  const stroke = attr(t, "stroke-width");
  if (t.startsWith("<path")) {
    const d = attr(t, "d");
    if (!stroke) return d;
    // trazo: solo se soporta sobre poligonos de rectas con uniones redondas (como el sello Nova)
    const cmds = parsePath(d);
    if (cmds.some((k) => !["M", "L", "Z"].includes(k.c))) throw new Error(`${file}: un trazo solo se hornea sobre rectas`);
    if (attr(t, "stroke-linejoin") !== "round") throw new Error(`${file}: el trazo debe tener uniones redondas`);
    return offsetPolygon(cmds.filter((k) => k.c !== "Z").map((k) => k.a), Number(stroke) / 2);
  }
  if (stroke) throw new Error(`${file}: trazo sobre rect/circle no soportado`);
  if (t.startsWith("<circle")) return circlePath(+attr(t, "cx"), +attr(t, "cy"), +attr(t, "r"));
  const rot = attr(t, "transform")?.match(/rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)/);
  if (attr(t, "transform") && !rot) throw new Error(`${file}: transform no soportado`);
  return rectPath({ x: +attr(t, "x"), y: +attr(t, "y"), w: +attr(t, "width"), h: +attr(t, "height"), r: +(attr(t, "rx") ?? 0), rotate: rot ? +rot[1] : 0, cx: rot ? +rot[2] : 50, cy: rot ? +rot[3] : 50 });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
  if (files.length === 0) throw new Error("docs/stamps/ no tiene SVG");
  const k = 100 / 96; // el circulo de 96 de diametro del diseno pasa a medir 100 (= la casilla)
  const out = files.map((f) => {
    const id = f.replace(/^\d+-/, "").replace(/\.svg$/, "");
    if (!NAMES[id]) throw new Error(`${f}: falta su nombre en NAMES`);
    const [ox, oy] = OPTICAL[id] ?? [0, 0];
    const cmds = parsePath(mapPath(parsePath(glyphOf(readFileSync(new URL(f, dir), "utf8"), f)), 1, ox, oy));
    const path = mapPath(cmds, k, 50 - 50 * k, 50 - 50 * k); // espacio de casilla (100)
    const strip = mapPath(parsePath(path), 1.37, 0, 0); // pieza de 137 del strip
    const piece = `<path fill=\\"{{fg}}\\" fill-rule=\\"evenodd\\" d=\\"M0 68.5A68.5 68.5 0 1 0 137 68.5A68.5 68.5 0 1 0 0 68.5Z${strip}\\"/>`;
    return `  { id: "${id}", name: "${NAMES[id]}", path: "${path}", strip: "${piece}" },`;
  });
  writeFileSync(
    new URL("../src/lib/stamp-art.ts", import.meta.url),
    `// Sellos que el negocio puede elegir (fuente: docs/stamps/*.svg). Generado con \`node scripts/build-stamps.mjs\`: no editar a mano.
// \`path\`: el dibujo en el espacio de la casilla (100 = su diametro). \`strip\`: la casilla llena del strip de Apple (137 px,
// el dibujo recortado en transparente; \`{{fg}}\` = color del texto del pase). Solo cambia el dibujo: color y tamano los pone la app.
export const GENERATED_STAMPS = [
${out.join("\n")}
] as const;
`,
  );
  console.log(`src/lib/stamp-art.ts regenerado (${out.length} sellos)`);
}
