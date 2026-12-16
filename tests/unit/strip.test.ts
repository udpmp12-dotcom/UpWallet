import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { rowSizes } from "@/lib/card-layout";
import { stampSize } from "@/lib/strip-svg";
import { stripImages, stripSvg } from "@/modules/wallet/strip";

const alphaBox = async (png: Buffer) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, x1 = -1, y0 = info.height, y1 = -1;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3]! > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1, corner: data[3]! };
};

describe("strip de Apple Wallet", () => {
  it("entrega las tres resoluciones: 375x194, 750x388 y 1125x582", async () => {
    const files = (await stripImages(12, 7, "#ffffff"))!;
    expect(Object.keys(files).sort()).toEqual(["strip.png", "strip@2x.png", "strip@3x.png"]);
    for (const [name, [w, h]] of Object.entries({ "strip.png": [375, 194], "strip@2x.png": [750, 388], "strip@3x.png": [1125, 582] })) {
      const m = await sharp(files[name]!).metadata();
      expect([m.width, m.height, m.hasAlpha]).toEqual([w, h, true]);
    }
  });

  it("fondo transparente y todo dentro de la zona segura (84 px por lado) con cualquier N y visitas", async () => {
    for (let n = 2; n <= 12; n++) {
      for (const v of [0, Math.floor(n / 2), n - 1, n]) {
        const png = (await stripImages(n, v, "#000000"))!["strip@3x.png"]!;
        const b = await alphaBox(png);
        expect(b.corner, `N=${n} v=${v}: esquina opaca`).toBe(0);
        expect(b.x0, `N=${n} v=${v}`).toBeGreaterThanOrEqual(84);
        expect(b.x1, `N=${n} v=${v}`).toBeLessThanOrEqual(1125 - 84);
        expect(b.y0).toBeGreaterThanOrEqual(0);
        expect(b.y1).toBeLessThan(582);
      }
    }
  });

  it("las casillas llenan el strip: mas grandes que antes y centradas verticalmente (con 2 filas o con una)", async () => {
    for (const n of [2, 5, 8, 12]) {
      const b = await alphaBox((await stripImages(n, 0, "#fff"))!["strip@3x.png"]!);
      expect(b.y0, `N=${n}`).toBeGreaterThanOrEqual(26);
      expect(Math.abs(b.y0 - (582 - 1 - b.y1)), `N=${n}: centrado vertical`).toBeLessThanOrEqual(2);
      expect(b.y1 - b.y0 + 1, `N=${n}: alto ocupado`).toBeGreaterThanOrEqual(141); // la casilla mas chica (12 en 2 filas = 141) ya supera los 137 de antes
    }
    const two = await alphaBox((await stripImages(8, 0, "#fff"))!["strip@3x.png"]!);
    expect(two.y1 - two.y0 + 1).toBe(438); // 2 filas de 210 + 18
  });

  it("el diametro depende de la fila mas ancha y del numero de filas", () => {
    expect(stampSize(rowSizes(12))).toBe(141); // 6 + 6: manda el ancho
    expect(stampSize(rowSizes(8))).toBe(210); // 4 + 4: manda el alto
    expect(stampSize(rowSizes(2))).toBe(220); // una fila de 2: tope
    expect(stampSize(rowSizes(6))).toBe(141);
  });

  it("cada fila va centrada horizontalmente", async () => {
    for (const n of [2, 5, 8, 11]) {
      const b = await alphaBox((await stripImages(n, 0, "#fff"))!["strip@3x.png"]!);
      expect(Math.abs(b.x0 - (1125 - 1 - b.x1)), `N=${n}`).toBeLessThanOrEqual(2);
    }
  });

  it("el SVG usa el color que se le pasa y las 4 piezas de casilla", () => {
    const svg = stripSvg(12, 7, "#123456");
    expect(svg).toContain("#123456");
    expect(svg).not.toContain("{{fg}}");
    expect(svg).not.toContain("#FFF6E8");
    for (const id of ["lleno", "vacio", "premio-pendiente", "premio-disponible"]) expect(svg).toContain(`id="${id}"`);
    expect((svg.match(/<use /g) ?? []).length).toBe(12);
  });

  it("mas de 12 casillas (programas anteriores) o menos de 2: no hay strip", async () => {
    expect(await stripImages(13, 3, "#fff")).toBeNull();
    expect(await stripImages(50, 3, "#fff")).toBeNull();
    expect(await stripImages(1, 0, "#fff")).toBeNull();
  });

  it("las visitas se limitan a [0, N]", async () => {
    expect(stripSvg(5, 99, "#fff")).toBe(stripSvg(5, 5, "#fff"));
    expect(stripSvg(5, -3, "#fff")).toBe(stripSvg(5, 0, "#fff"));
  });
});
