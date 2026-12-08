import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { MAX_LOGO_BYTES, normalizeLogo } from "@/modules/tenants/logo";

const base = (w: number, h: number, ch: 3 | 4 = 4) =>
  sharp({ create: { width: w, height: h, channels: ch, background: { r: 200, g: 30, b: 30, alpha: ch === 4 ? 0.5 : 1 } } });
const info = async (b: Buffer) => sharp(b).metadata();
const rejected = async (b: Buffer) => {
  try {
    await normalizeLogo(b);
    return false;
  } catch (e) {
    return e instanceof AppError && e.code === "invalid";
  }
};

describe("normalizeLogo: entradas validas", () => {
  it("PNG se conserva como PNG con su transparencia", async () => {
    const m = await info(await normalizeLogo(await base(300, 300).png().toBuffer()));
    expect(m).toMatchObject({ format: "png", width: 300, height: 300, hasAlpha: true });
  });
  it("JPEG y WebP se convierten a PNG", async () => {
    expect((await info(await normalizeLogo(await base(400, 400, 3).jpeg().toBuffer()))).format).toBe("png");
    expect((await info(await normalizeLogo(await base(400, 400).webp().toBuffer()))).format).toBe("png");
  });
  it("reduce a 512 px conservando la proporcion y no agranda imagenes chicas", async () => {
    const big = await info(await normalizeLogo(await base(1600, 800, 3).jpeg({ quality: 70 }).toBuffer()));
    expect([big.width, big.height]).toEqual([512, 256]);
    expect((await info(await normalizeLogo(await base(100, 100).png().toBuffer()))).width).toBe(100);
  });
  it("respeta la orientacion EXIF de fotos de celular y no conserva EXIF", async () => {
    const rotated = await sharp({ create: { width: 400, height: 200, channels: 3, background: "#c82020" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect((await info(rotated)).orientation).toBe(6); // la entrada de la prueba realmente lleva la orientacion
    const m = await info(await normalizeLogo(rotated));
    expect([m.width, m.height]).toEqual([200, 400]);
    expect(m.exif).toBeUndefined();
  });
});

describe("normalizeLogo: entradas hostiles", () => {
  it("rechaza SVG (puede llevar scripts)", async () => {
    expect(await rejected(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><script>alert(1)</script><rect width="100" height="100"/></svg>'))).toBe(true);
  });
  it("rechaza GIF", async () => expect(await rejected(await base(100, 100, 3).gif().toBuffer())).toBe(true));
  it("rechaza texto, vacio, truncado y demasiado chico", async () => {
    expect(await rejected(Buffer.from("esto no es una imagen ".repeat(50)))).toBe(true);
    expect(await rejected(Buffer.alloc(0))).toBe(true);
    const png = await base(300, 300).png().toBuffer();
    expect(await rejected(png.subarray(0, Math.floor(png.length / 2)))).toBe(true);
    expect(await rejected(await base(20, 20).png().toBuffer())).toBe(true);
  });
  it("rechaza archivos de mas de 512 KB", async () => {
    expect(await rejected(Buffer.alloc(MAX_LOGO_BYTES + 1, 1))).toBe(true);
  });
  it("rechaza una bomba de descompresion (36 Mpx en pocos KB)", async () => {
    const bomb = await sharp({ create: { width: 6000, height: 6000, channels: 3, background: "#fff" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(MAX_LOGO_BYTES);
    expect(await rejected(bomb)).toBe(true);
  });
  it("polyglot: la cola con scripts desaparece al recodificar", async () => {
    const png = await base(300, 300).png().toBuffer();
    const out = await normalizeLogo(Buffer.concat([png, Buffer.from("<script>alert('x')</script><?php system($_GET['c']); ?>")]));
    expect(out.includes(Buffer.from("<script>"))).toBe(false);
    expect(out.includes(Buffer.from("<?php"))).toBe(false);
  });
});
