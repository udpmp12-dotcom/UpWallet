import { describe, expect, it } from "vitest";
import { PLANS, UNLIMITED, isWithinLimit, planForStatus } from "@/modules/billing/plans";

describe("planes", () => {
  it("los estados de Stripe con acceso dan Pro", () => {
    for (const s of ["active", "trialing", "past_due"]) expect(planForStatus(s)).toBe("pro");
  });
  it("cualquier otro estado da Gratis (incluido uno desconocido)", () => {
    for (const s of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused", "none", "", "algo-nuevo"]) expect(planForStatus(s)).toBe("free");
  });
  it("Gratis tiene limites y Pro no", () => {
    expect(PLANS.free.limits.maxCustomers).toBeGreaterThan(0);
    expect(PLANS.free.limits.maxStaff).toBeGreaterThan(0);
    expect(PLANS.pro.limits).toEqual({ maxCustomers: null, maxStaff: null });
    expect(UNLIMITED).toEqual({ maxCustomers: null, maxStaff: null });
  });
  it("isWithinLimit permite hasta limite-1 y bloquea en el limite", () => {
    expect(isWithinLimit(5, 4)).toBe(true);
    expect(isWithinLimit(5, 5)).toBe(false);
    expect(isWithinLimit(5, 99)).toBe(false);
    expect(isWithinLimit(0, 0)).toBe(false);
    expect(isWithinLimit(null, 1_000_000)).toBe(true);
  });
});
