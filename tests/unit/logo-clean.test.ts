import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { tidyLogo } from "@/modules/wallet/logo-clean";

const px = async (png: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 4;
  return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
};

/** Cuadro blanco de 100x100 con un cuadrado azul de 40x40 en el centro y un punto blanco adentro. */
const whiteBoxLogo = () =>
  sharp({ create: { width: 100, height: 100, channels: 3, background: "#ffffff" } })
    .composite([
      { input: { create: { width: 40, height: 40, channels: 3, background: "#0044cc" } }, left: 30, top: 30 },
      { input: { create: { width: 10, height: 10, channels: 3, background: "#ffffff" } }, left: 45, top: 45 },
    ])
    .png()
    .toBuffer();

describe("tidyLogo", () => {
  it("quita el fondo blanco y recorta los margenes: el dibujo llena la imagen", async () => {
    const out = await tidyLogo(await whiteBoxLogo());
    const m = await sharp(out).metadata();
    expect([m.width, m.height]).toEqual([40, 40]);
    expect((await px(out, 0, 0))[3]).toBe(255); // el azul ya toca el borde
    expect(await px(out, 5, 5)).toEqual([0, 68, 204, 255]);
  });

  it("conserva el blanco de adentro del dibujo (no esta conectado con el borde)", async () => {
    const out = await tidyLogo(await whiteBoxLogo());
    expect(await px(out, 20, 20)).toEqual([255, 255, 255, 255]);
  });

  it("un logo blanco sobre fondo transparente no se borra", async () => {
    const white = await sharp({ create: { width: 60, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: { create: { width: 30, height: 20, channels: 3, background: "#ffffff" } }, left: 10, top: 20 }])
      .png()
      .toBuffer();
    const out = await tidyLogo(white);
    const m = await sharp(out).metadata();
    expect([m.width, m.height]).toEqual([30, 20]);
    expect((await px(out, 10, 10))[3]).toBe(255);
  });

  it("un logo sin fondo solo se recorta", async () => {
    const png = await sharp({ create: { width: 80, height: 80, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: { create: { width: 20, height: 10, channels: 3, background: "#ff0000" } }, left: 40, top: 40 }])
      .png()
      .toBuffer();
    const m = await sharp(await tidyLogo(png)).metadata();
    expect([m.width, m.height]).toEqual([20, 10]);
  });

  it("una imagen toda blanca no se destruye: devuelve el original", async () => {
    const blank = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#ffffff" } }).png().toBuffer();
    expect(await tidyLogo(blank)).toEqual(blank);
  });
});
