import { describe, expect, it } from "vitest";
import { footerOf, headlineOf } from "@/modules/programs/copy";

describe("textos de la tarjeta", () => {
  const rules = { stampsRequired: 10, rewardName: "Café gratis" };
  it("sin textos propios usan los de la plantilla", () => {
    expect(headlineOf({})).toBe("Tu próxima recompensa");
    expect(footerOf(rules)).toBe("10 visitas · Café gratis");
  });
  it("los textos propios ganan; {n} es el numero de visitas; vacios o en blanco vuelven al de la plantilla", () => {
    expect(headlineOf({ headline: "Su próximo café, gratis." })).toBe("Su próximo café, gratis.");
    expect(footerOf({ ...rules, footer: "{n} visitas · 1 café gratis" })).toBe("10 visitas · 1 café gratis");
    expect(headlineOf({ headline: "   " })).toBe("Tu próxima recompensa");
    expect(footerOf({ ...rules, footer: "  " })).toBe("10 visitas · Café gratis");
  });
});
