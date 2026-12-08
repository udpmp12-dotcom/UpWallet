import { describe, expect, it } from "vitest";
import { DUMMY_HASH, hashSecret, verifySecret } from "@/lib/auth/password";

describe("scrypt", () => {
  it("verifica el secreto correcto y rechaza el incorrecto", async () => {
    const h = await hashSecret("TestPass-2026-local");
    expect(await verifySecret("TestPass-2026-local", h)).toBe(true);
    expect(await verifySecret("testpass-2026-local", h)).toBe(false);
    expect(await verifySecret("", h)).toBe(false);
  });
  it("usa sal distinta cada vez y nunca guarda el secreto en claro", async () => {
    const [a, b] = await Promise.all([hashSecret("482915"), hashSecret("482915")]);
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$")).toBe(true);
    expect(a).not.toContain("482915");
  });
  it("un hash mal formado nunca verifica (ni lanza)", async () => {
    for (const bad of ["", "x", "scrypt$", "scrypt$a", "bcrypt$a$b", "scrypt$$"]) expect(await verifySecret("x", bad)).toBe(false);
  });
  it("el hash de relleno (usuario inexistente) nunca coincide", async () => {
    expect(await verifySecret("cualquiera", DUMMY_HASH)).toBe(false);
    expect(await verifySecret("", DUMMY_HASH)).toBe(false);
  });
});
