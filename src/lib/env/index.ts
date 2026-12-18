import "server-only";
import { z } from "zod";

// `VAR=` vacio (como queda al copiar .env.example) cuenta como no definida
const optionalUrl = z.preprocess((v) => (v === "" ? undefined : v), z.url().optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.url(),

  DATABASE_URL: z.string().min(1),

  // Firma los QR de los clientes, los codigos de los pases de Wallet y los tokens del web service de Apple.
  // Rotarlo invalida los pases de Wallet ya guardados: no hacerlo sin un plan.
  QR_SIGNING_SECRET: z.string().min(32, "QR_SIGNING_SECRET debe tener al menos 32 caracteres"),

  // Billing: sin configurar, la facturacion queda desactivada y no se aplican limites de plan
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_PRO: z.string().optional(), // id del Price (price_...) del plan Pro
  STRIPE_API_URL: optionalUrl, // solo desarrollo/pruebas: apuntar a stripe-mock
  // Limitador de frecuencia compartido entre replicas (Upstash Redis, API REST). Sin configurar usa memoria local.
  UPSTASH_REDIS_REST_URL: optionalUrl,
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  // Correo (Resend): recuperacion de contrasena. Sin configurar, el enlace solo se registra en el log (desarrollo).
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(), // ej. "UpWallet <no-reply@upwallet.com.mx>"; el dominio debe estar verificado en Resend
  // "Adecuar mi logo": un workflow de n8n redibuja el logo (horizontal, transparente, con contraste). Todo o nada; sin configurar el boton se oculta.
  N8N_LOGO_WEBHOOK_URL: optionalUrl, // URL de produccion del webhook (.../webhook/upwallet-logo)
  N8N_WEBHOOK_SECRET: z.string().optional(), // se manda en la cabecera X-Upwallet-Secret
  // Wallet: cada grupo es todo o nada (ver GROUPS abajo)
  GOOGLE_WALLET_ISSUER_ID: z.string().optional(),
  GOOGLE_WALLET_SERVICE_ACCOUNT_JSON: z.string().optional(),
  APPLE_PASS_TYPE_ID: z.string().optional(),
  APPLE_TEAM_ID: z.string().optional(),
  APPLE_WWDR_CERT_BASE64: z.string().optional(), // certificado intermedio de Apple (PEM en base64)
  APPLE_PASS_SIGNER_CERT_BASE64: z.string().optional(), // certificado Pass Type ID (PEM en base64)
  APPLE_PASS_SIGNER_KEY_BASE64: z.string().optional(), // llave privada (PEM en base64)
  APPLE_PASS_SIGNER_KEY_PASSPHRASE: z.string().optional(),
  APPLE_APNS_HOST: z.string().default("api.push.apple.com"), // sandbox: api.sandbox.push.apple.com
});

// Un grupo a medias es un error de configuracion: mejor fallar al arrancar que ofrecer un boton roto.
const GROUPS: Record<string, string[]> = {
  Stripe: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_PRO"],
  Correo: ["RESEND_API_KEY", "EMAIL_FROM"],
  "Upstash Redis": ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
  "Google Wallet": ["GOOGLE_WALLET_ISSUER_ID", "GOOGLE_WALLET_SERVICE_ACCOUNT_JSON"],
  "Apple Wallet": [
    "APPLE_PASS_TYPE_ID",
    "APPLE_TEAM_ID",
    "APPLE_WWDR_CERT_BASE64",
    "APPLE_PASS_SIGNER_CERT_BASE64",
    "APPLE_PASS_SIGNER_KEY_BASE64",
  ],
};

type Env = z.infer<typeof schema>;

function load(): Env {
  const parsed = schema.safeParse(process.env);

  if (!parsed.success) {
    // Solo nombres de variables, nunca valores
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Variables de entorno invalidas:\n${issues.join("\n")}`);
  }

  for (const [group, keys] of Object.entries(GROUPS)) {
    const set = keys.filter((k) => process.env[k]);
    if (set.length > 0 && set.length < keys.length) {
      const missing = keys.filter((k) => !process.env[k]);
      throw new Error(`Configuracion incompleta de ${group}. Faltan: ${missing.join(", ")}`);
    }
  }
  return parsed.data;
}

// Durante `next build` Next importa las rutas para analizarlas pero no ejecuta nada de la app: no hay secretos
// (y no deben hornearse en la imagen). La validacion estricta ocurre al arrancar el servidor (instrumentation.ts)
// y en el primer uso.
export const env: Env = process.env.NEXT_PHASE === "phase-production-build" ? (process.env as unknown as Env) : load();
