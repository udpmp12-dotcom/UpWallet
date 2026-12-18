import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { googleHeroPng, googleLogoPng, HERO_H, HERO_W } from "@/modules/wallet/google-images";

const px = async (png: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
};

/** Logo horizontal 3:1 transparente con un rectangulo blanco: como el que deja n8n. */
const wideLogo = () =>
  sharp({ create: { width: 900, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: { create: { width: 900, height: 300, channels: 4, background: "#ffffff" } }, left: 0, top: 0 }])
    .png()
    .toBuffer();

describe("googleLogoPng (Google recorta el logo en circulo)", () => {
  it("devuelve un cuadrado de 660 px del color de la marca con el logo centrado y con margen", async () => {
    const out = await googleLogoPng(await wideLogo(), "#112233");
    const m = await sharp(out).metadata();
    expect([m.width, m.height]).toEqual([660, 660]);
    expect(await px(out, 5, 5)).toEqual([17, 34, 51, 255]); // esquina: color de marca (queda fuera del circulo)
    expect(await px(out, 330, 330)).toEqual([255, 255, 255, 255]); // centro: el logo
    expect(await px(out, 330, 40)).toEqual([17, 34, 51, 255]); // margen arriba: el logo no toca el borde del circulo
    // El logo horizontal no pasa de ~2/3 del ancho: sus puntas quedan dentro del circulo
    expect(await px(out, 80, 330)).toEqual([17, 34, 51, 255]);
  });
});

describe("googleHeroPng (cuadricula de visitas)", () => {
  it("mide 1032 x 336 sobre el color de la marca", async () => {
    const out = (await googleHeroPng(8, 3, "#ffffff", "#112233"))!;
    const m = await sharp(out).metadata();
    expect([m.width, m.height]).toEqual([HERO_W, HERO_H]);
    expect(await px(out, 2, 2)).toEqual([17, 34, 51, 255]);
  });
  it("cambia al sumar una visita", async () => {
    const a = await googleHeroPng(8, 3, "#ffffff", "#112233");
    const b = await googleHeroPng(8, 4, "#ffffff", "#112233");
    expect(a!.equals(b!)).toBe(false);
  });
  it.each([[1], [13]])("devuelve null si el programa tiene %i casillas (no cabe)", async (n) => {
    expect(await googleHeroPng(n, 0, "#ffffff", "#112233")).toBeNull();
  });
});
