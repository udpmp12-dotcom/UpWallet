import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { composeLogo } from "@/modules/wallet/logo-adapt";
import { parsePlan } from "@/modules/wallet/logo-ai";

/** Logo apilado de 200x300 sobre blanco: simbolo azul arriba, nombre rojo en medio, frase gris pequena abajo. */
const stacked = () =>
  sharp({ create: { width: 200, height: 300, channels: 3, background: "#ffffff" } })
    .composite([
      { input: { create: { width: 80, height: 80, channels: 3, background: "#0044cc" } }, left: 60, top: 20 },
      { input: { create: { width: 160, height: 40, channels: 3, background: "#cc0000" } }, left: 20, top: 120 },
      { input: { create: { width: 100, height: 10, channels: 3, background: "#888888" } }, left: 50, top: 250 },
    ])
    .png()
    .toBuffer();

describe("composeLogo", () => {
  it("pone simbolo y nombre en una fila y descarta la frase", async () => {
    const out = (await composeLogo(await stacked(), [
      { x: 0.25, y: 0.05, w: 0.5, h: 0.3 }, // simbolo
      { x: 0.05, y: 0.35, w: 0.9, h: 0.2 }, // nombre
    ]))!;
    const m = await sharp(out).metadata();
    expect(m.height).toBe(256);
    expect(m.width!).toBeGreaterThan(m.height! * 2); // quedo horizontal
    const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
    expect(px(10, 128)).toEqual([0, 68, 204, 255]); // simbolo a la izquierda
    expect(px(info.width - 10, 128)).toEqual([204, 0, 0, 255]); // nombre a la derecha
  });

  it("devuelve null si ninguna caja trae dibujo", async () => {
    expect(await composeLogo(await stacked(), [{ x: 0, y: 0.9, w: 0.1, h: 0.05 }])).toBeNull();
  });
});

describe("parsePlan (la respuesta del modelo no es de fiar)", () => {
  it("acepta un plan valido y recorta las cajas que se salen", () => {
    const plan = parsePlan({ note: "ok", parts: [{ x: 0.5, y: 0, w: 0.8, h: 0.5 }] });
    expect(plan?.parts[0]).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });
  it.each([
    [null],
    [{ parts: [] }],
    [{ parts: [{ x: -1, y: 0, w: 0.5, h: 0.5 }] }],
    [{ parts: [{ x: 0, y: 0, w: "a", h: 0.5 }] }],
    [{ parts: Array.from({ length: 9 }, () => ({ x: 0, y: 0, w: 0.5, h: 0.5 })) }],
  ])("rechaza %j", (raw) => {
    expect(parsePlan(raw)).toBeNull();
  });
});
