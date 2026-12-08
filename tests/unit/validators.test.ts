import { describe, expect, it } from "vitest";
import { claimCardInput } from "@/modules/customers/validators";
import { createProgramInput, stampsRules, updateProgramInput } from "@/modules/programs/validators";
import { createStaffInput, ownerLoginInput, staffLoginInput } from "@/modules/staff/validators";
import { email, signupInput, slug } from "@/modules/tenants/validators";

describe("slug", () => {
  it("acepta minusculas, numeros y guiones; normaliza mayusculas y espacios", () => {
    expect(slug.parse("  Mi-Cafe-1 ")).toBe("mi-cafe-1");
  });
  it("rechaza formatos invalidos", () => {
    for (const bad of ["ab", "-abc", "abc-", "a b c", "ñandu", "a".repeat(41), "../etc", "a/b", ""]) expect(slug.safeParse(bad).success).toBe(false);
  });
  it("rechaza nombres reservados que chocarian con rutas", () => {
    for (const r of ["admin", "api", "dashboard", "login", "scan", "c", "signup"]) expect(slug.safeParse(r).success).toBe(false);
  });
});

describe("email", () => {
  it("recorta y pasa a minusculas", () => expect(email.parse("  Dueno@Test.LOCAL ")).toBe("dueno@test.local"));
  it("rechaza lo que no es un email", () => {
    for (const bad of ["", "x", "a@", "@b.com", "a b@c.com"]) expect(email.safeParse(bad).success).toBe(false);
  });
});

describe("signupInput", () => {
  const ok = { tenantName: "Cafe", slug: "mi-cafe", ownerName: "Ana", email: "a@b.co", password: "x".repeat(10) };
  it("acepta un alta valida", () => expect(signupInput.safeParse(ok).success).toBe(true));
  it("exige password de 10 a 128 caracteres", () => {
    expect(signupInput.safeParse({ ...ok, password: "x".repeat(9) }).success).toBe(false);
    expect(signupInput.safeParse({ ...ok, password: "x".repeat(129) }).success).toBe(false);
  });
});

describe("claimCardInput (alta publica del cliente)", () => {
  const ok = { name: "Maria", phone: "(614) 555-0142", email: "", consent: "on" };
  it("normaliza el telefono a solo digitos", () => {
    expect(claimCardInput.parse(ok).phone).toBe("6145550142");
    expect(claimCardInput.parse({ ...ok, phone: "+52 614-555-0142" }).phone).toBe("526145550142");
  });
  it("rechaza telefonos de menos de 10 o mas de 15 digitos", () => {
    for (const bad of ["12345", "123456789", "1".repeat(16), "abc", ""]) expect(claimCardInput.safeParse({ ...ok, phone: bad }).success).toBe(false);
  });
  it("el email es opcional: vacio se vuelve undefined", () => {
    expect(claimCardInput.parse(ok).email).toBeUndefined();
    expect(claimCardInput.parse({ ...ok, email: "Maria@Test.com" }).email).toBe("maria@test.com");
  });
  it("exige consentimiento explicito", () => {
    expect(claimCardInput.safeParse({ ...ok, consent: undefined }).success).toBe(false);
    expect(claimCardInput.safeParse({ ...ok, consent: "off" }).success).toBe(false);
    expect(claimCardInput.safeParse({ ...ok, consent: "true" }).success).toBe(false);
  });
});

describe("personal", () => {
  it("el PIN son exactamente 6 digitos", () => {
    for (const bad of ["12345", "1234567", "12345a", "", "      "]) expect(createStaffInput.safeParse({ name: "Ana", username: "ana1", pin: bad }).success).toBe(false);
    expect(createStaffInput.safeParse({ name: "Ana", username: "ana1", pin: "000000" }).success).toBe(true);
  });
  it("el usuario va en minusculas con caracteres seguros", () => {
    expect(createStaffInput.parse({ name: "Ana", username: " Ana.Perez ", pin: "123456" }).username).toBe("ana.perez");
    for (const bad of ["ab", "a b c", "a/b", "x".repeat(31), "<script>"]) expect(createStaffInput.safeParse({ name: "Ana", username: bad, pin: "123456" }).success).toBe(false);
  });
  it("login de dueno y de empleado", () => {
    expect(ownerLoginInput.safeParse({ email: "A@b.co", password: "x" }).success).toBe(true);
    expect(ownerLoginInput.safeParse({ email: "no-email", password: "x" }).success).toBe(false);
    expect(staffLoginInput.safeParse({ tenantSlug: "mi-cafe", username: "ana1", pin: "123456" }).success).toBe(true);
    expect(staffLoginInput.safeParse({ tenantSlug: "mi-cafe", username: "ana1", pin: "12" }).success).toBe(false);
  });
});

describe("programas", () => {
  const base = { name: "Tarjeta", stampsRequired: "8", rewardName: "Cafe" };
  it("convierte los numeros del formulario y pone cooldown 5 por defecto", () => {
    const p = createProgramInput.parse(base);
    expect(p.stampsRequired).toBe(8);
    expect(p.cooldownMinutes).toBe(5);
  });
  it("limita las visitas a 2-12 y el cooldown a 0-1440", () => {
    for (const bad of ["1", "13", "50", "51", "x", "2.5"]) expect(createProgramInput.safeParse({ ...base, stampsRequired: bad }).success).toBe(false);
    for (const ok of ["2", "12"]) expect(createProgramInput.safeParse({ ...base, stampsRequired: ok }).success).toBe(true);
    expect(updateProgramInput.safeParse({ name: "Pr", rewardName: "Re", cooldownMinutes: "3", stampsRequired: "13" }).success).toBe(false);
    for (const bad of ["-1", "1441", "x"]) expect(createProgramInput.safeParse({ ...base, cooldownMinutes: bad }).success).toBe(false);
    expect(createProgramInput.safeParse({ ...base, cooldownMinutes: "0" }).success).toBe(true);
  });
  it("al editar, stampsRequired es opcional", () => {
    expect(updateProgramInput.parse({ name: "Pr", rewardName: "Re", cooldownMinutes: "3" }).stampsRequired).toBeUndefined();
    expect(updateProgramInput.parse({ name: "Pr", rewardName: "Re", cooldownMinutes: "3", stampsRequired: "10" }).stampsRequired).toBe(10);
  });
  it("titular y pie: opcionales, maximo 40 caracteres, vacio = sin texto propio", () => {
    const p = createProgramInput.parse({ ...base, headline: "  Su próximo café, gratis.  ", footer: "" });
    expect(p.headline).toBe("Su próximo café, gratis.");
    expect(p.footer).toBeUndefined();
    expect(createProgramInput.parse(base).headline).toBeUndefined();
    expect(createProgramInput.safeParse({ ...base, headline: "x".repeat(41) }).success).toBe(false);
    expect(createProgramInput.safeParse({ ...base, footer: "x".repeat(41) }).success).toBe(false);
    expect(createProgramInput.safeParse({ ...base, headline: "x".repeat(40), footer: "x".repeat(40) }).success).toBe(true);
    expect(updateProgramInput.parse({ name: "Pr", rewardName: "Re", cooldownMinutes: "3", footer: "{n} visitas" }).footer).toBe("{n} visitas");
  });
  it("las reglas guardadas de programas anteriores (hasta 50 visitas) se siguen leyendo", () => {
    expect(stampsRules.parse({ stampsRequired: 30, rewardName: "Premio" }).stampsRequired).toBe(30);
  });
  it("las reglas guardadas se completan con el cooldown por defecto (programas viejos)", () => {
    expect(stampsRules.parse({ stampsRequired: 5, rewardName: "Premio" }).cooldownMinutes).toBe(5);
    expect(stampsRules.safeParse({ stampsRequired: 1, rewardName: "Premio" }).success).toBe(false);
  });
});
