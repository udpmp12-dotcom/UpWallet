import { afterEach, describe, expect, it, vi } from "vitest";

const loadEnv = async () => {
  vi.resetModules();
  return import("@/lib/env");
};

const GROUPS = {
  google: ["GOOGLE_WALLET_ISSUER_ID", "GOOGLE_WALLET_SERVICE_ACCOUNT_JSON"],
  apple: ["APPLE_PASS_TYPE_ID", "APPLE_TEAM_ID", "APPLE_WWDR_CERT_BASE64", "APPLE_PASS_SIGNER_CERT_BASE64", "APPLE_PASS_SIGNER_KEY_BASE64"],
  upstash: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
  stripe: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_PRO"],
};
const clearAll = () => Object.values(GROUPS).flat().forEach((k) => vi.stubEnv(k, ""));

describe("validacion de entorno", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("con todo configurado arranca", async () => {
    await expect(loadEnv()).resolves.toBeDefined();
  });
  it("sin ninguna variable de wallet ni Stripe arranca (son opcionales)", async () => {
    clearAll();
    await expect(loadEnv()).resolves.toBeDefined();
  });
  it.each(Object.entries(GROUPS))("un grupo a medias (%s) impide arrancar y nombra lo que falta", async (_name, keys) => {
    clearAll();
    vi.stubEnv(keys[0]!, "https://algo.example.com"); // valido como URL y como texto
    await expect(loadEnv()).rejects.toThrow(/Configuracion incompleta.*Faltan: /);
  });
  it("una URL opcional vacia (VAR= copiado de .env.example) cuenta como no definida", async () => {
    vi.stubEnv("STRIPE_API_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    await expect(loadEnv()).resolves.toBeDefined();
  });
  it("exige secretos de al menos 32 caracteres", async () => {
    vi.stubEnv("QR_SIGNING_SECRET", "corto");
    await expect(loadEnv()).rejects.toThrow(/QR_SIGNING_SECRET/);
  });
  it("exige DATABASE_URL y una URL publica valida", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(loadEnv()).rejects.toThrow(/DATABASE_URL/);
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "no-es-url");
    await expect(loadEnv()).rejects.toThrow(/NEXT_PUBLIC_APP_URL/);
  });
  it("durante `next build` no valida (no hay secretos en la imagen), pero fuera del build si", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    await expect(loadEnv()).resolves.toBeDefined();
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    await expect(loadEnv()).rejects.toThrow(/DATABASE_URL/);
  });
  it("el error nombra las variables pero nunca imprime sus valores", async () => {
    vi.stubEnv("QR_SIGNING_SECRET", "valor-secreto-corto");
    await expect(loadEnv()).rejects.toThrow(/^(?!.*valor-secreto-corto)/s);
  });
});
