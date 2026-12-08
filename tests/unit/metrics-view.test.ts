import { describe, expect, it } from "vitest";
import { axisTicks, chartPaths, labelIndexes, percentChange } from "@/modules/metrics/view";

describe("percentChange", () => {
  it("sube, baja y se queda igual", () => {
    expect(percentChange(112, 100)).toEqual({ kind: "up", pct: 12 });
    expect(percentChange(50, 100)).toEqual({ kind: "down", pct: 50 });
    expect(percentChange(7, 7)).toEqual({ kind: "flat", pct: 0 });
    expect(percentChange(0, 0)).toEqual({ kind: "flat", pct: 0 });
  });
  it("no inventa un porcentaje cuando antes habia cero", () => {
    expect(percentChange(5, 0)).toEqual({ kind: "new", pct: 0 });
  });
  it("de algo a cero es una baja del 100%", () => {
    expect(percentChange(0, 8)).toEqual({ kind: "down", pct: 100 });
  });
});

describe("axisTicks", () => {
  it("usa pasos redondos que cubren el maximo", () => {
    expect(axisTicks(270)).toEqual([0, 100, 200, 300, 400]);
    expect(axisTicks(9)).toEqual([0, 5, 10, 15, 20]);
    expect(axisTicks(4)).toEqual([0, 1, 2, 3, 4]);
  });
  it("con maximo 0 sigue dando un eje valido", () => {
    expect(axisTicks(0)).toEqual([0, 1, 2, 3, 4]);
  });
  it("el ultimo valor nunca queda por debajo del maximo", () => {
    for (const max of [1, 3, 17, 99, 101, 640, 1234, 99999]) expect(axisTicks(max).at(-1)!).toBeGreaterThanOrEqual(max);
  });
});

describe("chartPaths", () => {
  it("dibuja de izquierda a derecha y cierra el area en la base", () => {
    const { line, area } = chartPaths([0, 50, 100], 100);
    expect(line).toBe("M0.00,100.00 L50.00,50.00 L100.00,0.00");
    expect(area).toBe(`${line} L100.00,100 L0.00,100 Z`);
  });
  it("un solo dato es una linea horizontal; el cero no se sale del lienzo", () => {
    expect(chartPaths([5], 10).line).toBe("M0,50.00 L100,50.00");
    expect(chartPaths([0, 0], 0).line).toBe("M0.00,100.00 L100.00,100.00");
  });
});

describe("labelIndexes", () => {
  it("incluye primero y ultimo", () => {
    expect(labelIndexes(30)).toEqual([0, 7, 15, 22, 29]);
    expect(labelIndexes(3)).toEqual([0, 1, 2]);
  });
});

import { escapeLike, formatPhone, parseCustomerFilter, parsePage } from "@/modules/metrics/view";

describe("clientes: ayudas de la lista", () => {
  it("filtro y pagina aceptan lo valido y caen a un valor seguro", () => {
    expect([parseCustomerFilter("ready"), parseCustomerFilter("inactive"), parseCustomerFilter(["ready", "x"])]).toEqual(["ready", "inactive", "ready"]);
    expect([parseCustomerFilter("x"), parseCustomerFilter(undefined), parseCustomerFilter("ready;drop")]).toEqual(["all", "all", "all"]);
    expect([parsePage("3"), parsePage("0"), parsePage("-2"), parsePage("1.5"), parsePage("abc"), parsePage(undefined), parsePage("999999")]).toEqual([3, 1, 1, 1, 1, 1, 1]);
  });
  it("telefono de 10 digitos con espacios; otros largos sin tocar", () => {
    expect(formatPhone("5550123456")).toBe("55 5012 3456");
    expect(formatPhone("525550123456")).toBe("525550123456");
  });
  it("escapeLike deja % _ y \\ como texto", () => {
    expect(escapeLike("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });
});
