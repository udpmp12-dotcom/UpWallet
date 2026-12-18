import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DEFAULT_STAMP, STAMP_IDS, STAMP_LIST, stampOf } from "@/lib/stamps";
import { createProgramInput, stampsRules, updateProgramInput } from "@/modules/programs/validators";
import { stripImages, stripSvg } from "@/modules/wallet/strip";

// glyphOf (el lector de los SVG de docs/stamps) vive en un script: se prueba aqui con los archivos reales
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
const builder = await import("../../scripts/build-stamps.mjs");

const base = { name: "Pr", stampsRequired: "8", rewardName: "Re", cooldownMinutes: "5" };

describe("sellos", () => {
  it("son 11 (la estrella de siempre + los 10 nuevos), con id y nombre unicos", () => {
    expect(STAMP_LIST).toHaveLength(11);
    expect(new Set(STAMP_IDS).size).toBe(11);
    expect(new Set(STAMP_LIST.map((s) => s.name)).size).toBe(11);
    expect(DEFAULT_STAMP).toBe("estrella");
  });

  it("stampOf cae a la estrella si el id no existe", () => {
    expect(stampOf("flora").id).toBe("flora");
    expect(stampOf("borrado").id).toBe("estrella");
    expect(stampOf(undefined).id).toBe("estrella");
  });

  it("cada dibujo es un solo contorno de comandos absolutos, sin nada ejecutable", () => {
    for (const s of STAMP_LIST) {
      expect(s.path, s.id).toMatch(/^M[-\d. ]+[MLHVCQAZ\d.\- ]*Z$/);
      expect(s.path, s.id).not.toMatch(/[a-y]/); // sin comandos relativos ni etiquetas
      expect(s.strip, s.id).toContain("{{fg}}");
      expect(s.strip, s.id).not.toMatch(/<script|href|on\w+=/i);
    }
  });

  it("el strip de Apple se dibuja con el sello elegido y la estrella sigue igual que antes", async () => {
    const svgs = STAMP_LIST.map((s) => stripSvg(8, 3, "#ffffff", s.id));
    expect(new Set(svgs).size).toBe(11); // cada sello da un strip distinto
    expect(stripSvg(8, 3, "#ffffff")).toBe(stripSvg(8, 3, "#ffffff", "estrella"));
    for (const s of STAMP_LIST) {
      const png = (await stripImages(8, 3, "#ffffff", s.id))!["strip@3x.png"]!;
      const m = await sharp(png).metadata();
      expect([m.width, m.height]).toEqual([1125, 432]);
    }
  });

  it("el dibujo queda dentro de la casilla con margen (radio <= 42 de 50) y no la llena toda", async () => {
    for (const s of STAMP_LIST.filter((x) => x.size === 1)) {
      const W = 200;
      const buf = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#000"/><path fill="#fff" fill-rule="evenodd" d="${s.path}"/></svg>`))
        .removeAlpha()
        .raw()
        .toBuffer();
      let maxR = 0, on = 0;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (buf[(y * W + x) * 3]! > 127) { on++; maxR = Math.max(maxR, Math.hypot(x + 0.5 - W / 2, y + 0.5 - W / 2) / (W / 100)); }
      expect(maxR, s.id).toBeLessThanOrEqual(42);
      expect(on, s.id).toBeGreaterThan(W * W * 0.04); // no vacio
    }
  });

  it("cada dibujo esta centrado a ojo: el punto medio entre el centro de su caja y su centro de masa cae en el centro de la casilla", async () => {
    for (const s of STAMP_LIST.filter((x) => x.size === 1)) {
      const W = 200;
      const buf = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#000"/><path fill="#fff" fill-rule="evenodd" d="${s.path}"/></svg>`))
        .removeAlpha()
        .raw()
        .toBuffer();
      let n = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = W, y1 = 0;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (buf[(y * W + x) * 3]! > 127) { n++; sx += x; sy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const u = W / 100;
      expect(Math.abs(((x0 + x1) / 2 / u + sx / n / u) / 2 - 50), `${s.id} en x`).toBeLessThan(3);
      expect(Math.abs(((y0 + y1) / 2 / u + sy / n / u) / 2 - 50), `${s.id} en y`).toBeLessThan(3);
    }
  });

  it("el lector rechaza SVG con scripts, sin viewBox 100 o con colores", () => {
    const ok = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#fff"/><circle cx="50" cy="50" r="20" fill="#000"/></svg>';
    expect(builder.glyphOf(ok, "ok.svg")).toMatch(/^M/);
    expect(() => builder.glyphOf(ok.replace("</svg>", "<script>1</script></svg>"), "x.svg")).toThrow(/no permitidos/);
    expect(() => builder.glyphOf(ok.replace("0 0 100 100", "0 0 24 24"), "x.svg")).toThrow(/viewBox/);
    expect(() => builder.glyphOf(ok.replace('fill="#000"', 'fill="#f00"'), "x.svg")).toThrow(/negro/);
  });

  describe("en las reglas de la tarjeta", () => {
    it("sin sello o con uno que ya no existe, la estrella (las tarjetas viejas no se rompen)", () => {
      const r = { stampsRequired: 8, rewardName: "Re", cooldownMinutes: 5 };
      expect(stampsRules.parse(r).stamp).toBe("estrella");
      expect(stampsRules.parse({ ...r, stamp: "borrado" }).stamp).toBe("estrella");
      expect(stampsRules.parse({ ...r, stamp: "flora" }).stamp).toBe("flora");
    });
    it("al crear o editar solo acepta sellos de la lista", () => {
      expect(createProgramInput.parse({ ...base, stamp: "nova" }).stamp).toBe("nova");
      expect(createProgramInput.parse(base).stamp).toBeUndefined();
      expect(createProgramInput.safeParse({ ...base, stamp: "<svg>" }).success).toBe(false);
      expect(updateProgramInput.safeParse({ name: "Pr", rewardName: "Re", cooldownMinutes: "3", stamp: "x" }).success).toBe(false);
      expect(updateProgramInput.parse({ name: "Pr", rewardName: "Re", cooldownMinutes: "3" }).stamp).toBeUndefined();
    });
  });
});
