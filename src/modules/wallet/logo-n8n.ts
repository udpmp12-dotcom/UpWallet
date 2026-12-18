import "server-only";
import sharp from "sharp";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { HEX_COLOR } from "@/modules/tenants/brand";
import { tidyLogo } from "./logo-clean";

/** Cabecera con el secreto compartido. En n8n: credencial "Header Auth" con este mismo nombre y el valor de N8N_WEBHOOK_SECRET. */
export const N8N_SECRET_HEADER = "X-Upwallet-Secret";

const TIMEOUT_MS = 120_000; // el modelo de imagen tarda: normalmente 20 a 60 s
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;
const MAX_SIDE = 512; // igual que normalizeLogo: es lo que se guarda
const MIN_TRANSPARENT = 0.005; // al menos 0.5 % de pixeles transparentes para dar por bueno el fondo

export const logoN8nAvailable = () => Boolean(env.N8N_LOGO_WEBHOOK_URL && env.N8N_WEBHOOK_SECRET);

/**
 * Valida lo que devuelve n8n (nunca se confia en ello): debe ser una imagen real, con fondo transparente, y se
 * re-codifica a PNG de maximo 512 px, recortada al ras. Devuelve null si no cumple.
 */
export async function acceptEnhancedLogo(raw: Buffer): Promise<Buffer | null> {
  if (raw.length === 0 || raw.length > MAX_RESPONSE_BYTES) return null;
  try {
    const img = sharp(raw, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const meta = await img.metadata();
    if (!meta.format || !["png", "webp"].includes(meta.format) || !meta.hasAlpha) return null;
    const { data, info } = await img
      .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Fondo transparente: n8n recorta el logo al ras, asi que las esquinas pueden ser dibujo (no sirven de senal).
    // Un cuadro de color opaco no tiene ningun pixel transparente; un logo real, al menos algunos huecos.
    const { width: w, height: h } = info;
    let clear = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! < 32) clear++;
    if (clear < w * h * MIN_TRANSPARENT) return null;
    const png = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
    return await tidyLogo(png);
  } catch {
    return null;
  }
}

/**
 * Manda el logo al workflow de n8n, que lo redibuja horizontal, transparente y con el contraste correcto para el color
 * de la tarjeta. Devuelve null si n8n no esta configurado, falla o responde algo que no sirve (el llamador usa el limpiador local).
 */
export async function enhanceLogo(png: Buffer, cardColor: string): Promise<Buffer | null> {
  const url = env.N8N_LOGO_WEBHOOK_URL;
  const secret = env.N8N_WEBHOOK_SECRET;
  if (!url || !secret) return null;
  try {
    const form = new FormData();
    form.set("logo", new Blob([new Uint8Array(png)], { type: "image/png" }), "logo.png");
    if (HEX_COLOR.test(cardColor)) form.set("card_color", cardColor);
    const res = await fetch(url, {
      method: "POST",
      headers: { [N8N_SECRET_HEADER]: secret },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logger.warn("logo-n8n: n8n respondio con error", { status: res.status });
      return null;
    }
    const out = await acceptEnhancedLogo(Buffer.from(await res.arrayBuffer()));
    if (!out) logger.warn("logo-n8n: la imagen de n8n no es valida (formato o fondo no transparente)");
    return out;
  } catch (e) {
    logger.warn("logo-n8n: fallo la consulta", { error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}
