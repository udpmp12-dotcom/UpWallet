import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { ctx, setClientIp } from "../helpers/request-context";

describe("rateLimit", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("permite hasta el limite y bloquea despues", async () => {
    const k = `a-${Math.random()}`;
    expect([await rateLimit(k, 3, 1000), await rateLimit(k, 3, 1000), await rateLimit(k, 3, 1000)]).toEqual([true, true, true]);
    expect(await rateLimit(k, 3, 1000)).toBe(false);
    expect(await rateLimit(k, 3, 1000)).toBe(false);
  });
  it("la ventana se reinicia al vencer", async () => {
    const k = `b-${Math.random()}`;
    for (let i = 0; i < 3; i++) await rateLimit(k, 3, 1000);
    expect(await rateLimit(k, 3, 1000)).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(await rateLimit(k, 3, 1000)).toBe(true);
  });
  it("las claves no se afectan entre si", async () => {
    const [x, y] = [`x-${Math.random()}`, `y-${Math.random()}`];
    for (let i = 0; i < 5; i++) await rateLimit(x, 2, 1000);
    expect(await rateLimit(x, 2, 1000)).toBe(false);
    expect(await rateLimit(y, 2, 1000)).toBe(true);
  });
});

describe("clientIp", () => {
  it("toma la primera IP de x-forwarded-for", async () => {
    ctx.headers.set("x-forwarded-for", "203.0.113.7, 10.0.0.1");
    expect(await clientIp()).toBe("203.0.113.7");
  });
  it("cae a x-real-ip y luego a 'unknown'", async () => {
    ctx.headers.set("x-real-ip", "198.51.100.4");
    expect(await clientIp()).toBe("198.51.100.4");
    ctx.headers.delete("x-real-ip");
    expect(await clientIp()).toBe("unknown");
    setClientIp("1.1.1.1");
    expect(await clientIp()).toBe("1.1.1.1");
  });
});
