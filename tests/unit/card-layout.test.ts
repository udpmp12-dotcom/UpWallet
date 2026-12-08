import { describe, expect, it } from "vitest";
import { MAX_STAMPS, MIN_STAMPS, qrModulePx, rowSizes, tileState } from "@/lib/card-layout";

describe("reparto de casillas por fila", () => {
  it("2 a 6 casillas: una fila; 7 a 12: dos filas balanceadas", () => {
    expect(Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 2, rowSizes(i + 2).join("+")]))).toEqual({
      2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "4+3", 8: "4+4", 9: "5+4", 10: "5+5", 11: "6+5", 12: "6+6",
    });
  });
  it("siempre suma N y nunca pasa de 6 por fila", () => {
    for (let n = MIN_STAMPS; n <= MAX_STAMPS; n++) {
      const rows = rowSizes(n);
      expect(rows.reduce((a, b) => a + b, 0)).toBe(n);
      expect(Math.max(...rows)).toBeLessThanOrEqual(6);
    }
  });
  it("fuera de 2 a 12 (o no entero) no hay cuadricula", () => {
    for (const bad of [0, 1, 13, 50, 2.5, NaN]) expect(() => rowSizes(bad)).toThrow(RangeError);
  });
});

describe("estado de cada casilla", () => {
  const states = (n: number, v: number) => Array.from({ length: n }, (_, i) => tileState(i, n, v));
  it("llenas las visitas, vacias las que faltan y la ultima es el premio", () => {
    expect(states(5, 2)).toEqual(["lleno", "lleno", "vacio", "vacio", "premio-pendiente"]);
    expect(states(4, 0)).toEqual(["vacio", "vacio", "vacio", "premio-pendiente"]);
  });
  it("la ultima casilla se enciende solo al completar las visitas", () => {
    expect(states(4, 3).at(-1)).toBe("premio-pendiente");
    expect(states(4, 4)).toEqual(["lleno", "lleno", "lleno", "premio-disponible"]);
  });
});

describe("QR a pantalla completa", () => {
  it("modulos enteros, simbolo hasta el 90 % del ancho y margen de al menos 3 modulos", () => {
    for (const w of [360, 375, 390, 412, 430]) {
      for (const n of [41, 45, 49]) {
        const m = qrModulePx(w, n);
        expect(Number.isInteger(m)).toBe(true);
        expect(n * m).toBeLessThanOrEqual(0.9 * w);
        expect((w - n * m) / (2 * m)).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it("valores de referencia del documento (390 px)", () => {
    expect([41, 45, 49].map((n) => qrModulePx(390, n))).toEqual([8, 7, 7]);
  });
});
