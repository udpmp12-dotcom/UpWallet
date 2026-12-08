import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { loadEnv } from "vite";
import { makeAppleCerts, makeGoogleKey, makeTlsCert } from "../helpers/certs";

const TEST_DB = "loyalty_test";
export const APNS_PORT = 18443;

/** URL de administrador (dueno de las tablas) a un servidor Postgres. Local: la de .env.local. CI: TEST_DATABASE_ADMIN_URL. */
function adminUrl(): URL {
  const raw =
    process.env.TEST_DATABASE_ADMIN_URL ??
    loadEnv("", process.cwd(), "").DATABASE_MIGRATION_URL ??
    process.env.DATABASE_MIGRATION_URL;
  if (!raw) {
    throw new Error("Falta una base de datos para las pruebas: define TEST_DATABASE_ADMIN_URL (o DATABASE_MIGRATION_URL en .env.local)");
  }
  return new URL(raw);
}

/**
 * Una sola vez por corrida: recrea una base `loyalty_test` desde cero, aplica TODAS las migraciones reales y
 * prepara credenciales de prueba. Nunca toca la base de desarrollo.
 */
export default async function setup() {
  const url = adminUrl();

  const maintenance = new URL(url);
  maintenance.pathname = "/postgres";
  const admin = postgres(maintenance.toString(), { max: 1, onnotice: () => undefined });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  const testAdmin = new URL(url);
  testAdmin.pathname = `/${TEST_DB}`;
  const migrator = postgres(testAdmin.toString(), { max: 1, onnotice: () => undefined });
  await migrate(drizzle(migrator), { migrationsFolder: "drizzle/migrations" });
  await migrator.end();

  // La app se conecta con el mismo usuario pero actuando COMO app_user: asi RLS se aplica de verdad
  // y no hace falta conocer ni cambiar la contrasena de app_user.
  const appUrl = new URL(testAdmin);
  appUrl.searchParams.set("options", "-c role=app_user");

  // Credenciales falsas para los pases y el servidor APNs de prueba
  const dir = join(tmpdir(), `loyalty-test-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  const apple = makeAppleCerts();
  const google = makeGoogleKey();
  const tls = makeTlsCert();
  writeFileSync(join(dir, "apns-cert.pem"), tls.cert);
  writeFileSync(join(dir, "apns-key.pem"), tls.key);
  writeFileSync(join(dir, "google-public.pem"), google.publicKey);

  const b64 = (s: string) => Buffer.from(s).toString("base64");
  Object.assign(process.env, {
    NODE_ENV: "test",
    NEXT_PUBLIC_APP_URL: "https://app.test.example",
    DATABASE_URL: appUrl.toString(),
    DATABASE_MIGRATION_URL: testAdmin.toString(),
    TEST_DB_ADMIN_URL: testAdmin.toString(),
    TEST_TMP_DIR: dir,
    QR_SIGNING_SECRET: "test-qr-secret-0123456789abcdef0123456789abcdef",
    // Stripe (modo test). Con STRIPE_MOCK_URL las pruebas de Checkout/portal van contra stripe-mock.
    STRIPE_SECRET_KEY: "sk_test_automatedtests123",
    STRIPE_WEBHOOK_SECRET: "whsec_automated_tests_secret",
    STRIPE_PRICE_PRO: "price_test_pro",
    ...(process.env.STRIPE_MOCK_URL ? { STRIPE_API_URL: process.env.STRIPE_MOCK_URL } : {}),
    // Wallets
    GOOGLE_WALLET_ISSUER_ID: "3388000000000000001",
    GOOGLE_WALLET_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: "wallet-test@test-project.iam.gserviceaccount.com", private_key: google.privateKey }),
    APPLE_PASS_TYPE_ID: "pass.test.loyalty",
    APPLE_TEAM_ID: "TESTTEAM01",
    APPLE_WWDR_CERT_BASE64: b64(apple.wwdr),
    APPLE_PASS_SIGNER_CERT_BASE64: b64(apple.signerCert),
    APPLE_PASS_SIGNER_KEY_BASE64: b64(apple.signerKey),
    APPLE_APNS_HOST: `localhost:${APNS_PORT}`,
    // El cliente HTTP/2 confia en el certificado del APNs falso
    NODE_EXTRA_CA_CERTS: join(dir, "apns-cert.pem"),
  });

  return () => undefined;
}

export const readTmp = (name: string) => readFileSync(join(process.env.TEST_TMP_DIR!, name), "utf8");
