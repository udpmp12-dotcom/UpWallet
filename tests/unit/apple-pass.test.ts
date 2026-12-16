import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { buildPkpass } from "@/modules/wallet/apple";
import type { AppleConfig } from "@/modules/wallet/config";
import type { PassData } from "@/modules/wallet/service";
import { makeAppleCerts } from "../helpers/certs";
import { readZip } from "../helpers/zip";

const certs = makeAppleCerts();
const cfg: AppleConfig = {
  passTypeId: "pass.test.loyalty", teamId: "TESTTEAM01",
  wwdr: Buffer.from(certs.wwdr), signerCert: Buffer.from(certs.signerCert), signerKey: Buffer.from(certs.signerKey),
  apnsHost: "api.push.apple.com",
};
const CARD = "22222222-2222-2222-2222-222222222222";
const opts = { authToken: "t".repeat(43), webServiceUrl: "https://app.example.com/api/wallet/apple" };

const mkData = (over: Partial<PassData> = {}): PassData => ({
  tenantName: "Cafe Prueba", programId: "p", programName: "Tarjeta cafe", cardId: CARD, customerName: "Maria Cliente",
  balance: 3, required: 8, rewardName: "Cafe gratis", rewardReady: false, walletCode: "LC1W.t.c.sig",
  brandColor: "#f4c430", textColor: "#000000", logoPng: null, logoScale: 100, logoUrl: "https://x/l.png", ...over,
});

const hasOpenssl = spawnSync("openssl", ["version"]).status === 0;

describe("pkpass", () => {
  let logo: Buffer;
  beforeAll(async () => {
    logo = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 120, g: 30, b: 30, alpha: 1 } } }).png().toBuffer();
  });

  it("es un zip cuyo manifest coincide con el SHA-1 de cada archivo", async () => {
    const files = readZip(await buildPkpass(cfg, mkData({ logoPng: logo }), opts));
    const manifest = JSON.parse(files["manifest.json"]!.toString());
    expect(Object.keys(manifest).sort()).toEqual(Object.keys(files).filter((n) => n !== "manifest.json" && n !== "signature").sort());
    for (const [name, sha] of Object.entries(manifest)) expect(createHash("sha1").update(files[name]!).digest("hex")).toBe(sha);
    expect(files["signature"]!.length).toBeGreaterThan(500);
  });

  it("pass.json lleva identificadores, web service, saldo y el codigo estatico", async () => {
    const pass = JSON.parse(readZip(await buildPkpass(cfg, mkData(), opts))["pass.json"]!.toString());
    expect(pass).toMatchObject({
      formatVersion: 1, passTypeIdentifier: "pass.test.loyalty", teamIdentifier: "TESTTEAM01", serialNumber: CARD,
      organizationName: "Cafe Prueba", webServiceURL: opts.webServiceUrl, authenticationToken: opts.authToken,
    });
    expect(opts.authToken.length).toBeGreaterThanOrEqual(16); // minimo que exige Apple
    expect(pass.storeCard.headerFields[0]).toMatchObject({ key: "balance", label: "VISITAS", value: "3/8" });
    expect(pass.storeCard.headerFields[0].changeMessage).toContain("%@");
    expect(pass.storeCard.headerFields[0].changeMessage).toMatch(/visitas/i);
    expect(pass.barcodes[0]).toMatchObject({ format: "PKBarcodeFormatQR", message: "LC1W.t.c.sig", altText: "by UpWallet" });
  });

  it("sin campos primarios (el strip va detras de ellos): cliente en secundarios y premio en auxiliares", async () => {
    const pass = JSON.parse(readZip(await buildPkpass(cfg, mkData(), opts))["pass.json"]!.toString());
    expect(pass.storeCard.primaryFields ?? []).toEqual([]);
    expect(pass.storeCard.secondaryFields).toEqual([expect.objectContaining({ key: "customer", label: "CLIENTE", value: "Maria Cliente" })]);
    expect(pass.storeCard.auxiliaryFields).toEqual([expect.objectContaining({ key: "reward", label: "PREMIO", value: "Cafe gratis" })]);
    const ready = JSON.parse(readZip(await buildPkpass(cfg, mkData({ balance: 8, rewardReady: true }), opts))["pass.json"]!.toString());
    expect(ready.storeCard.auxiliaryFields[0].label).toBe("¡PREMIO DISPONIBLE!");
  });

  it("incluye el strip en 3 resoluciones, con transparencia, y entra al manifest", async () => {
    const files = readZip(await buildPkpass(cfg, mkData(), opts));
    const dims = async (n: string) => { const m = await sharp(files[n]!).metadata(); return [m.width, m.height, m.hasAlpha]; };
    expect(await dims("strip.png")).toEqual([375, 144, true]);
    expect(await dims("strip@2x.png")).toEqual([750, 288, true]);
    expect(await dims("strip@3x.png")).toEqual([1125, 432, true]);
    expect(Object.keys(JSON.parse(files["manifest.json"]!.toString()))).toEqual(expect.arrayContaining(["strip.png", "strip@2x.png", "strip@3x.png"]));
  });

  it("el icono NO lleva transparencia (va opaco sobre el color de marca)", async () => {
    const files = readZip(await buildPkpass(cfg, mkData(), opts));
    for (const n of ["icon.png", "icon@2x.png", "icon@3x.png"]) {
      const { data, info } = await sharp(files[n]!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 3; i < data.length; i += info.channels) expect(data[i]).toBe(255);
    }
  });

  it("un programa de mas de 12 casillas (anterior al limite) sigue generando pase, sin strip", async () => {
    const files = readZip(await buildPkpass(cfg, mkData({ required: 20 }), opts));
    expect(files["strip.png"]).toBeUndefined();
    expect(JSON.parse(files["pass.json"]!.toString()).storeCard.headerFields[0].value).toBe("3/20");
  });

  it("aplica los colores de marca y el texto por contraste", async () => {
    const pass = JSON.parse(readZip(await buildPkpass(cfg, mkData({ brandColor: "#102030", textColor: "#ffffff" }), opts))["pass.json"]!.toString());
    expect([pass.backgroundColor, pass.foregroundColor, pass.labelColor]).toEqual(["rgb(16, 32, 48)", "rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
  });

  it("con logo: iconos y logo en todos los tamanos que exige Apple, sin logoText", async () => {
    const files = readZip(await buildPkpass(cfg, mkData({ logoPng: logo }), opts));
    const dims = async (n: string) => { const m = await sharp(files[n]!).metadata(); return [m.width, m.height]; };
    expect(await dims("icon.png")).toEqual([29, 29]);
    expect(await dims("icon@2x.png")).toEqual([58, 58]);
    expect(await dims("icon@3x.png")).toEqual([87, 87]);
    for (const n of ["logo.png", "logo@2x.png", "logo@3x.png"]) expect(files[n]).toBeDefined();
    expect(JSON.parse(files["pass.json"]!.toString()).logoText).toBeUndefined();
  });

  it("el tamano del logo achica la imagen: 100 % llena la caja de 160 x 50 pt y 50 % la mitad", async () => {
    const wide = await sharp({ create: { width: 800, height: 250, channels: 4, background: { r: 10, g: 10, b: 10, alpha: 1 } } }).png().toBuffer();
    const size = async (scale: number) => {
      const files = readZip(await buildPkpass(cfg, mkData({ logoPng: wide, logoScale: scale }), opts));
      return Promise.all(["logo.png", "logo@2x.png", "logo@3x.png"].map(async (n) => { const m = await sharp(files[n]!).metadata(); return [m.width, m.height]; }));
    };
    expect(await size(100)).toEqual([[160, 50], [320, 100], [480, 150]]);
    expect(await size(50)).toEqual([[80, 25], [160, 50], [240, 75]]);
    expect(await size(40)).toEqual([[64, 20], [128, 40], [192, 60]]);
  });

  it("sin logo propio: va el logo por defecto del color del texto, sin nombre en texto y el icono sobre el color de marca", async () => {
    const files = readZip(await buildPkpass(cfg, mkData(), opts));
    expect(JSON.parse(files["pass.json"]!.toString()).logoText).toBeUndefined();
    // fondo amarillo -> texto negro: la silueta es negra y con fondo transparente, dentro de la caja de 160 x 50
    const logo = sharp(files["logo.png"]!);
    const meta = await logo.metadata();
    expect(meta.hasAlpha).toBe(true);
    expect(meta.width! <= 160 && meta.height! <= 50).toBe(true);
    expect(Math.max(meta.width! / 160, meta.height! / 50)).toBeCloseTo(1, 1);
    const { data } = await logo.raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 4)]).toEqual([0, 0, 0, 0]); // esquina transparente
    const solid = Array.from({ length: data.length / 4 }, (_, i) => data.subarray(i * 4, i * 4 + 4)).find((p) => p[3] === 255)!;
    expect([...solid.subarray(0, 3)]).toEqual([0, 0, 0]);
    // el icono es opaco: el color de marca con la silueta al centro
    const px = await sharp(files["icon.png"]!).raw().toBuffer();
    expect([...px.subarray(0, 3)]).toEqual([244, 196, 48]);
  });

  it("el logo por defecto tambien respeta el tamano elegido", async () => {
    const files = readZip(await buildPkpass(cfg, mkData({ logoScale: 50 }), opts));
    const m = await sharp(files["logo@3x.png"]!).metadata();
    expect(m.width! <= 240 && m.height! <= 75).toBe(true);
    expect(Math.max(m.width! / 240, m.height! / 75)).toBeCloseTo(1, 1);
  });

  it.skipIf(!hasOpenssl)("la firma PKCS#7 es valida sobre el manifest y FALLA si se altera", async () => {
    const files = readZip(await buildPkpass(cfg, mkData(), opts));
    const dir = mkdtempSync(join(tmpdir(), "pk-"));
    writeFileSync(join(dir, "signature"), files["signature"]!);
    writeFileSync(join(dir, "manifest.json"), files["manifest.json"]!);
    writeFileSync(join(dir, "tampered.json"), Buffer.concat([files["manifest.json"]!, Buffer.from(" ")]));
    const verify = (content: string) => spawnSync("openssl", ["smime", "-verify", "-inform", "DER", "-in", join(dir, "signature"), "-content", join(dir, content), "-noverify", "-binary", "-out", "/dev/null"]);
    expect(verify("manifest.json").status).toBe(0);
    expect(verify("tampered.json").status).not.toBe(0);
    // la firma incluye el certificado del firmante y el WWDR
    const certsInSig = execFileSync("openssl", ["pkcs7", "-inform", "DER", "-in", join(dir, "signature"), "-print_certs", "-noout"]).toString();
    expect(certsInSig).toContain("Pass Type ID: pass.test.loyalty");
    expect(certsInSig).toContain("Test WWDR CA");
  });
});
