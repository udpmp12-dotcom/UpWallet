import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { acceptEnhancedLogo } from "@/modules/wallet/logo-n8n";

/** Logo horizontal de 1200x400: rectangulo rojo en el centro, transparente alrededor. */
const transparentLogo = () =>
  sharp({ create: { width: 1200, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: { create: { width: 800, height: 200, channels: 4, background: "#cc0000" } }, left: 200, top: 100 }])
    .png()
    .toBuffer();

describe("acceptEnhancedLogo (la respuesta de n8n no es de fiar)", () => {
  it("acepta un PNG transparente, lo reduce a 512 px y lo recorta al ras", async () => {
    const out = (await acceptEnhancedLogo(await transparentLogo()))!;
    const m = await sharp(out).metadata();
    expect(m.format).toBe("png");
    expect(m.width!).toBeLessThanOrEqual(512);
    const ratio = m.width! / m.height!;
    expect(ratio).toBeGreaterThan(3.8); // solo queda el rectangulo rojo (800x200): 4 a 1, con holgura por el redondeo
    expect(ratio).toBeLessThan(4.2);
  });

  it("acepta un logo recortado al ras con el dibujo tocando las esquinas (como lo devuelve n8n)", async () => {
    const tight = await sharp({ create: { width: 600, height: 120, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([
        { input: { create: { width: 100, height: 120, channels: 4, background: "#ffffff" } }, left: 0, top: 0 }, // simbolo: llena la esquina
        { input: { create: { width: 450, height: 60, channels: 4, background: "#ffffff" } }, left: 150, top: 30 }, // nombre
      ])
      .png()
      .toBuffer();
    expect(await acceptEnhancedLogo(tight)).not.toBeNull();
  });

  it("rechaza una imagen con fondo opaco", async () => {
    const opaque = await sharp({ create: { width: 600, height: 200, channels: 4, background: "#ffffff" } }).png().toBuffer();
    expect(await acceptEnhancedLogo(opaque)).toBeNull();
  });

  it("rechaza una imagen sin canal alfa", async () => {
    const jpg = await sharp({ create: { width: 600, height: 200, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
    expect(await acceptEnhancedLogo(jpg)).toBeNull();
  });

  it.each([[Buffer.alloc(0)], [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")], [Buffer.from("no soy una imagen")]])(
    "rechaza basura (%#)",
    async (raw) => {
      expect(await acceptEnhancedLogo(raw)).toBeNull();
    },
  );
});
