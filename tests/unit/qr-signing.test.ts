import { describe, expect, it } from "vitest";
import { QR_TTL_SECONDS, signQr, signStaticCode, verifyQr, verifyWalletAuthToken, walletAuthToken } from "@/lib/security/qr-signing";

const S = "s".repeat(40);
const T = "11111111-1111-1111-1111-111111111111";
const C = "22222222-2222-2222-2222-222222222222";
const OTHER = "33333333-3333-3333-3333-333333333333";
const now = 1_800_000_000_000;

describe("QR rotativo (LC1)", () => {
  const tok = signQr(S, T, C, now);
  const p = tok.split(".");

  it("resuelve a la tarjeta mientras esta vigente", () => {
    expect(verifyQr(S, tok, now + 1000)).toEqual({ tenantId: T, cardId: C });
    expect(verifyQr(S, tok, now + (QR_TTL_SECONDS - 1) * 1000)).not.toBeNull();
  });
  it("expira tras el TTL", () => {
    expect(verifyQr(S, tok, now + (QR_TTL_SECONDS + 1) * 1000)).toBeNull();
  });
  it("rechaza otro secreto", () => expect(verifyQr("x".repeat(40), tok, now)).toBeNull());
  it("rechaza tarjeta, negocio o expiracion alterados", () => {
    expect(verifyQr(S, [p[0], p[1], OTHER, p[3], p[4]].join("."), now)).toBeNull();
    expect(verifyQr(S, [p[0], OTHER, p[2], p[3], p[4]].join("."), now)).toBeNull();
    expect(verifyQr(S, [p[0], p[1], p[2], String(Number(p[3]) + 99999), p[4]].join("."), now)).toBeNull();
  });
  it("rechaza firma truncada, basura y entradas enormes", () => {
    expect(verifyQr(S, tok.slice(0, -3), now)).toBeNull();
    for (const junk of ["", "hola", "a.b.c.d.e", "LC1.x.y.z", "a".repeat(5000)]) expect(verifyQr(S, junk, now)).toBeNull();
  });
});

describe("codigo estatico de wallet (LC1W)", () => {
  const st = signStaticCode(S, T, C);
  const sp = st.split(".");

  it("resuelve y no expira", () => {
    expect(verifyQr(S, st, now + 10 * 365 * 86400_000)).toEqual({ tenantId: T, cardId: C });
  });
  it("rechaza otro secreto y datos alterados", () => {
    expect(verifyQr("x".repeat(40), st)).toBeNull();
    expect(verifyQr(S, [sp[0], sp[1], OTHER, sp[3]].join("."))).toBeNull();
  });
  it("una firma de un formato NO sirve para el otro", () => {
    const rot = signQr(S, T, C, now).split(".");
    expect(verifyQr(S, `LC1W.${rot[1]}.${rot[2]}.${rot[4]}`)).toBeNull();
    expect(verifyQr(S, `LC1.${sp[1]}.${sp[2]}.9999999999.${sp[3]}`)).toBeNull();
  });
});

describe("token del web service de Apple", () => {
  const t = walletAuthToken(S, C);
  it("valida solo para su tarjeta", () => {
    expect(verifyWalletAuthToken(S, C, t)).toBe(true);
    expect(verifyWalletAuthToken(S, OTHER, t)).toBe(false);
    expect(verifyWalletAuthToken("x".repeat(40), C, t)).toBe(false);
  });
  it("no coincide con el codigo del QR de la misma tarjeta", () => {
    expect(t).not.toBe(signStaticCode(S, T, C).split(".")[3]);
  });
  it("rechaza vacio y longitudes distintas sin lanzar", () => {
    expect(verifyWalletAuthToken(S, C, "")).toBe(false);
    expect(verifyWalletAuthToken(S, C, "x")).toBe(false);
  });
});
