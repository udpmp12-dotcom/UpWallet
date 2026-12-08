import { createHmac, timingSafeEqual } from "node:crypto";

// Modulo puro (sin env ni framework): el secreto entra por parametro para poder probarlo aislado.
//
// Dos formatos, ambos con HMAC y version dentro del texto firmado (un formato no se puede falsificar con el otro):
//  - Rotativo (web):   LC1.<tenantId>.<cardId>.<expira unix s>.<hmac>   vence en 90 s
//  - Estatico (wallet): LC1W.<tenantId>.<cardId>.<hmac>                 no vence
// Un pase de Wallet no puede cambiar su codigo cada minuto, por eso existe el estatico. Lo que protege
// contra abuso en ese caso es que un empleado debe escanearlo y el cooldown por tarjeta.

const ROTATING = "LC1";
const STATIC = "LC1W";
export const QR_TTL_SECONDS = 90;

const mac = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("base64url");

const sameMac = (secret: string, body: string, given: string) => {
  const expected = Buffer.from(mac(secret, body));
  const g = Buffer.from(given);
  return expected.length === g.length && timingSafeEqual(expected, g);
};

export function signQr(secret: string, tenantId: string, cardId: string, nowMs = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + QR_TTL_SECONDS;
  const body = `${ROTATING}.${tenantId}.${cardId}.${exp}`;
  return `${body}.${mac(secret, body)}`;
}

/** Codigo permanente para el pase de Wallet. */
export function signStaticCode(secret: string, tenantId: string, cardId: string): string {
  const body = `${STATIC}.${tenantId}.${cardId}`;
  return `${body}.${mac(secret, body)}`;
}

/** Devuelve la tarjeta si la firma es valida (y, en el rotativo, no ha expirado); si no, null sin decir por que. */
export function verifyQr(
  secret: string,
  token: string,
  nowMs = Date.now(),
): { tenantId: string; cardId: string } | null {
  if (token.length > 300) return null;
  const parts = token.split(".");

  if (parts.length === 5 && parts[0] === ROTATING) {
    const [version, tenantId, cardId, expStr, sig] = parts as [string, string, string, string, string];
    if (!/^\d{1,12}$/.test(expStr)) return null;
    if (!sameMac(secret, `${version}.${tenantId}.${cardId}.${expStr}`, sig)) return null;
    return Number(expStr) * 1000 > nowMs ? { tenantId, cardId } : null;
  }

  if (parts.length === 4 && parts[0] === STATIC) {
    const [version, tenantId, cardId, sig] = parts as [string, string, string, string];
    return sameMac(secret, `${version}.${tenantId}.${cardId}`, sig) ? { tenantId, cardId } : null;
  }

  return null;
}

/** Credencial del Web Service de Apple Wallet para una tarjeta (sin guardarla: se deriva y se compara). */
export function walletAuthToken(secret: string, cardId: string): string {
  return mac(secret, `wallet-auth.v1.${cardId}`);
}

export function verifyWalletAuthToken(secret: string, cardId: string, given: string): boolean {
  return sameMac(secret, `wallet-auth.v1.${cardId}`, given);
}
