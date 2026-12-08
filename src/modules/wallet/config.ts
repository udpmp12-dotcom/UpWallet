import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";

export type GoogleConfig = { issuerId: string; clientEmail: string; privateKey: string };
export type AppleConfig = {
  passTypeId: string;
  teamId: string;
  wwdr: Buffer;
  signerCert: Buffer;
  signerKey: Buffer;
  signerKeyPassphrase?: string;
  apnsHost: string;
};

const serviceAccount = z.object({ client_email: z.string().min(3), private_key: z.string().min(50) });

/** null = Google Wallet no configurado (el boton no se ofrece). env ya garantiza que el grupo viene completo. */
export function googleConfig(): GoogleConfig | null {
  if (!env.GOOGLE_WALLET_ISSUER_ID || !env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON) return null;
  const parsed = serviceAccount.parse(JSON.parse(env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON));
  return { issuerId: env.GOOGLE_WALLET_ISSUER_ID, clientEmail: parsed.client_email, privateKey: parsed.private_key };
}

const b64 = (v: string) => Buffer.from(v, "base64");

export function appleConfig(): AppleConfig | null {
  if (
    !env.APPLE_PASS_TYPE_ID ||
    !env.APPLE_TEAM_ID ||
    !env.APPLE_WWDR_CERT_BASE64 ||
    !env.APPLE_PASS_SIGNER_CERT_BASE64 ||
    !env.APPLE_PASS_SIGNER_KEY_BASE64
  ) {
    return null;
  }
  return {
    passTypeId: env.APPLE_PASS_TYPE_ID,
    teamId: env.APPLE_TEAM_ID,
    wwdr: b64(env.APPLE_WWDR_CERT_BASE64),
    signerCert: b64(env.APPLE_PASS_SIGNER_CERT_BASE64),
    signerKey: b64(env.APPLE_PASS_SIGNER_KEY_BASE64),
    signerKeyPassphrase: env.APPLE_PASS_SIGNER_KEY_PASSPHRASE,
    apnsHost: env.APPLE_APNS_HOST,
  };
}
