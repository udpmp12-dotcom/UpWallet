import { createPublicKey, createVerify } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { __internal, buildSaveUrl, patchClass, patchObject } from "@/modules/wallet/google";
import type { GoogleConfig } from "@/modules/wallet/config";
import type { PassData } from "@/modules/wallet/service";
import { makeGoogleKey } from "../helpers/certs";

const key = makeGoogleKey();
const cfg: GoogleConfig = { issuerId: "3388000000000000001", clientEmail: "wallet-test@test-project.iam.gserviceaccount.com", privateKey: key.privateKey };
const CARD = "22222222-2222-2222-2222-222222222222";
const PROGRAM = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const data: PassData = {
  tenantName: "Cafe Prueba", programId: PROGRAM, programName: "Tarjeta cafe", cardId: CARD, customerName: "Maria Cliente",
  balance: 3, required: 8, rewardName: "Cafe gratis", rewardReady: false, walletCode: "LC1W.t.c.sig",
  brandColor: "#f4c430", textColor: "#000000", logoPng: null, logoScale: 100, logoUrl: "https://app.example.com/api/brand/cafe/logo?v=1&g=1",
  heroUrl: "https://app.example.com/api/wallet/google/hero/cafe/22222222-2222-2222-2222-222222222222?v=3-8-f4c430-estrella",
};

const decode = (jwt: string) => {
  const [h, b, s] = jwt.split(".") as [string, string, string];
  const valid = createVerify("RSA-SHA256").update(`${h}.${b}`).verify(createPublicKey(key.publicKey), Buffer.from(s, "base64url"));
  return { valid, claims: JSON.parse(Buffer.from(b, "base64url").toString()) };
};

describe("enlace Guardar en Google Wallet", () => {
  const url = buildSaveUrl(cfg, data, "https://app.example.com", 1_800_000_000_000);
  const { valid, claims } = decode(url.replace("https://pay.google.com/gp/v/save/", ""));

  it("es un JWT RS256 con firma valida y los claims de 'savetowallet'", () => {
    expect(url.startsWith("https://pay.google.com/gp/v/save/")).toBe(true);
    expect(valid).toBe(true);
    expect(claims).toMatchObject({ iss: cfg.clientEmail, aud: "google", typ: "savetowallet", origins: ["https://app.example.com"] });
  });
  it("clase y objeto con ids emisor.prefijo_uuid", () => {
    const [cls, obj] = [claims.payload.loyaltyClasses[0], claims.payload.loyaltyObjects[0]];
    expect(cls.id).toBe(`${cfg.issuerId}.p_${PROGRAM}`);
    expect(obj.id).toBe(`${cfg.issuerId}.c_${CARD}`);
    expect(obj.classId).toBe(cls.id);
  });
  it("la clase lleva programLogo (obligatorio en Google) y el color de marca", () => {
    const cls = claims.payload.loyaltyClasses[0];
    expect(cls.programLogo.sourceUri.uri).toBe(data.logoUrl);
    expect(cls.hexBackgroundColor).toBe("#f4c430");
    expect(cls.reviewStatus).toBe("UNDER_REVIEW");
  });
  it("el objeto lleva la imagen grande con las visitas y el texto dice visitas, no sellos", () => {
    const obj = claims.payload.loyaltyObjects[0];
    expect(obj.heroImage.sourceUri.uri).toBe(data.heroUrl);
    expect(obj.textModulesData[0].body).toBe("8 visitas = Cafe gratis");
    expect(JSON.stringify(claims)).not.toContain("sellos");
  });
  it("sin imagen grande (programa de mas de 12 casillas) el objeto no lleva heroImage", () => {
    const sin = __internal.loyaltyObject(cfg, { ...data, heroUrl: null });
    expect("heroImage" in sin).toBe(false);
  });
  it("el objeto lleva saldo y el codigo estatico; el JWT no filtra la llave privada", () => {
    const obj = claims.payload.loyaltyObjects[0];
    expect(obj.loyaltyPoints.balance.string).toBe("3/8");
    expect(obj.barcode).toMatchObject({ type: "QR_CODE", value: "LC1W.t.c.sig" });
    expect(url).not.toContain("PRIVATE");
    expect(JSON.stringify(claims)).not.toContain("PRIVATE");
  });
});

describe("actualizacion por API", () => {
  type Call = { url: string; method?: string; body?: string; auth?: string };
  let calls: Call[];
  let oauthCalls: number;
  const mk = (status: number) =>
    (async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      if (url.includes("oauth2")) {
        oauthCalls++;
        const params = new URLSearchParams(String(init!.body));
        const { valid, claims } = decode(params.get("assertion")!);
        calls.push({ url, body: JSON.stringify({ valid, scope: claims.scope, aud: claims.aud, grant: params.get("grant_type") }) });
        return new Response(JSON.stringify({ access_token: "tok-123", expires_in: 3600 }), { status: 200 });
      }
      calls.push({ url, method: init?.method, body: String(init?.body), auth: (init?.headers as Record<string, string>).authorization });
      return new Response("{}", { status });
    }) as typeof fetch;

  beforeEach(() => {
    calls = [];
    oauthCalls = 0;
    __internal.resetTokenCache();
  });

  it("OAuth con JWT firmado, scope de wallet y grant jwt-bearer", async () => {
    await patchObject(cfg, data, mk(200));
    expect(JSON.parse(calls[0]!.body!)).toEqual({ valid: true, scope: "https://www.googleapis.com/auth/wallet_object.issuer", aud: "https://oauth2.googleapis.com/token", grant: "urn:ietf:params:oauth:grant-type:jwt-bearer" });
  });
  it("PATCH del objeto: solo campos mutables, con bearer", async () => {
    expect(await patchObject(cfg, { ...data, balance: 4 }, mk(200))).toBe(true);
    const p = calls[1]!;
    expect(p.method).toBe("PATCH");
    expect(p.url).toBe(`https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(`${cfg.issuerId}.c_${CARD}`)}`);
    expect(p.auth).toBe("Bearer tok-123");
    const body = JSON.parse(p.body!);
    expect(Object.keys(body).sort()).toEqual(["heroImage", "loyaltyPoints", "textModulesData"]);
    expect(body.loyaltyPoints.balance.string).toBe("4/8");
  });
  it("reutiliza el token de acceso (una sola llamada OAuth)", async () => {
    await patchObject(cfg, data, mk(200));
    await patchObject(cfg, data, mk(200));
    expect(oauthCalls).toBe(1);
  });
  it("404 = el cliente nunca guardo el pase: false sin error; 500 lanza", async () => {
    expect(await patchObject(cfg, data, mk(404))).toBe(false);
    await expect(patchObject(cfg, data, mk(500))).rejects.toThrow();
  });
  it("patchClass actualiza solo color y logo de la clase del programa", async () => {
    expect(await patchClass(cfg, { programId: PROGRAM, tenantName: "X", brandColor: "#112233", logoUrl: "https://x.test/l.png" }, mk(200))).toBe(true);
    const p = calls[1]!;
    expect(p.url).toBe(`https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass/${encodeURIComponent(`${cfg.issuerId}.p_${PROGRAM}`)}`);
    expect(Object.keys(JSON.parse(p.body!)).sort()).toEqual(["hexBackgroundColor", "programLogo"]);
  });
});
