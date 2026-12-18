import "server-only";
import { createSign } from "node:crypto";
import type { GoogleConfig } from "./config";
import type { PassData } from "./service";

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

function signJwt(cfg: GoogleConfig, claims: Record<string, unknown>): string {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(claims));
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(cfg.privateKey);
  return `${head}.${body}.${b64url(sig)}`;
}

// Los ids de Google Wallet admiten letras, numeros, ".", "_" y "-"
const classId = (cfg: GoogleConfig, d: Pick<PassData, "programId">) => `${cfg.issuerId}.p_${d.programId}`;
const objectId = (cfg: GoogleConfig, d: PassData) => `${cfg.issuerId}.c_${d.cardId}`;

/** Campos que cambian con cada movimiento: tambien son los unicos que se actualizan por la API. */
function mutableFields(d: PassData) {
  return {
    // Imagen grande con la cuadricula de visitas: cambia con cada visita (URL nueva)
    ...(d.heroUrl ? { heroImage: { sourceUri: { uri: d.heroUrl }, contentDescription: { defaultValue: { language: "es", value: `${d.balance} de ${d.required} visitas` } } } } : {}),
    loyaltyPoints: { label: "Visitas", balance: { string: `${d.balance}/${d.required}` } },
    textModulesData: [
      {
        id: "reward",
        header: d.rewardReady ? "¡Premio disponible!" : "Premio",
        body: `${d.required} visitas = ${d.rewardName}`,
      },
    ],
  };
}

/** Campos de marca de la clase: tambien son los que se actualizan cuando el negocio cambia su logo o color. */
function brandFields(d: Pick<PassData, "brandColor" | "logoUrl" | "tenantName">) {
  return {
    hexBackgroundColor: d.brandColor,
    // programLogo es obligatorio en la clase. Google lo descarga desde sus servidores, asi que la URL debe ser publica (https)
    programLogo: {
      sourceUri: { uri: d.logoUrl },
      contentDescription: { defaultValue: { language: "es", value: d.tenantName } },
    },
  };
}

function loyaltyClass(cfg: GoogleConfig, d: PassData) {
  return {
    id: classId(cfg, d),
    issuerName: d.tenantName,
    programName: d.programName,
    // Google exige revision de las clases antes de mostrarlas a usuarios fuera de las cuentas de prueba
    reviewStatus: "UNDER_REVIEW",
    ...brandFields(d),
  };
}

function loyaltyObject(cfg: GoogleConfig, d: PassData) {
  return {
    id: objectId(cfg, d),
    classId: classId(cfg, d),
    state: "ACTIVE",
    accountName: d.customerName,
    accountId: d.cardId,
    barcode: { type: "QR_CODE", value: d.walletCode, alternateText: "" },
    ...mutableFields(d),
  };
}

/**
 * Enlace "Agregar a Google Wallet". La clase y el objeto viajan firmados dentro del JWT:
 * Google los crea al guardar, sin llamadas previas a la API.
 */
export function buildSaveUrl(cfg: GoogleConfig, d: PassData, appOrigin: string, nowMs = Date.now()): string {
  const jwt = signJwt(cfg, {
    iss: cfg.clientEmail,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(nowMs / 1000),
    origins: [appOrigin],
    payload: { loyaltyClasses: [loyaltyClass(cfg, d)], loyaltyObjects: [loyaltyObject(cfg, d)] },
  });
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

let cachedToken: { value: string; expiresAt: number; email: string } | null = null;

async function accessToken(cfg: GoogleConfig, fetchFn: typeof fetch): Promise<string> {
  if (cachedToken && cachedToken.email === cfg.clientEmail && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwt(cfg, {
    iss: cfg.clientEmail,
    scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`Google OAuth fallo (${res.status})`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000, email: cfg.clientEmail };
  return json.access_token;
}

/** Actualiza el pase ya guardado por el cliente. Devuelve false si el cliente nunca lo agrego (404). */
export async function patchObject(cfg: GoogleConfig, d: PassData, fetchFn: typeof fetch = fetch): Promise<boolean> {
  const token = await accessToken(cfg, fetchFn);
  const res = await fetchFn(
    `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(objectId(cfg, d))}`,
    {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(mutableFields(d)),
    },
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Google Wallet PATCH fallo (${res.status})`);
  return true;
}

/** Actualiza el color y logo de la clase (todos los pases del programa lo reflejan). false si la clase aun no existe. */
export async function patchClass(
  cfg: GoogleConfig,
  d: Pick<PassData, "programId" | "brandColor" | "logoUrl" | "tenantName">,
  fetchFn: typeof fetch = fetch): Promise<boolean> {
  const token = await accessToken(cfg, fetchFn);
  const res = await fetchFn(
    `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass/${encodeURIComponent(classId(cfg, d))}`,
    {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(brandFields(d)),
    },
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Google Wallet PATCH de clase fallo (${res.status})`);
  return true;
}

/** Solo para pruebas. */
export const __internal = { signJwt, loyaltyObject, loyaltyClass, resetTokenCache: () => (cachedToken = null) };
