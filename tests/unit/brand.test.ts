import { describe, expect, it } from "vitest";
import { brandFrom, contrastRatio, isLogoScale, parseHex, textColorFor, toRgbString } from "@/modules/tenants/brand";

describe("color de marca", () => {
  it("parseHex convierte #RRGGBB y rechaza lo demas", () => {
    expect(parseHex("#f4c430")).toEqual([244, 196, 48]);
    expect(parseHex("#000000")).toEqual([0, 0, 0]);
    for (const bad of ["red", "#12345", "#1234567", "f4c430", "#gggggg", "", "url(javascript:x)"]) expect(() => parseHex(bad)).toThrow();
  });

  it("toRgbString da el formato que espera Apple", () => {
    expect(toRgbString("#f4c430")).toBe("rgb(244, 196, 48)");
  });

  it("elige texto negro sobre fondos claros y blanco sobre oscuros", () => {
    expect(textColorFor("#ffffff")).toBe("#000000");
    expect(textColorFor("#f4c430")).toBe("#000000"); // amarillo
    expect(textColorFor("#000000")).toBe("#ffffff");
    expect(textColorFor("#1e1e1e")).toBe("#ffffff");
    expect(textColorFor("#102030")).toBe("#ffffff");
  });

  it("el texto elegido siempre cumple WCAG AA (>= 4.5:1) para cualquier color", () => {
    let worst = Infinity;
    for (let i = 0; i < 2000; i++) {
      const hex = "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
      const text = textColorFor(hex);
      worst = Math.min(worst, contrastRatio(parseHex(hex), parseHex(text)));
    }
    expect(worst).toBeGreaterThanOrEqual(4.5);
  });

  it("el contraste es simetrico y 21:1 entre blanco y negro", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([10, 20, 30], [200, 210, 220])).toBeCloseTo(contrastRatio([200, 210, 220], [10, 20, 30]), 10);
  });

  it("brandFrom arma la marca y versiona el logo por su fecha", () => {
    expect(brandFrom("#ffffff", null)).toEqual({ color: "#ffffff", textColor: "#000000", logoVersion: null, logoScale: 100 });
    expect(brandFrom("#ffffff", null, 60).logoScale).toBe(60);
    expect(brandFrom("#000000", new Date(1234)).logoVersion).toBe(1234);
  });
});

describe("tamano del logo", () => {
  it("acepta enteros de 40 a 100 y rechaza lo demas", () => {
    for (const ok of [40, 55, 100]) expect(isLogoScale(ok)).toBe(true);
    for (const bad of [39, 101, 0, -5, 60.5, NaN, "60", null, undefined]) expect(isLogoScale(bad)).toBe(false);
  });
});
