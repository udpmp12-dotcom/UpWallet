import "server-only";
import sharp from "sharp";
import { AppError } from "@/lib/errors";

export const MAX_LOGO_BYTES = 512 * 1024;
const MAX_PIXELS = 16_000_000; // evita "bombas de descompresion": un PNG diminuto que se expande a gigas
const MIN_SIDE = 48;
const ALLOWED = new Set(["png", "jpeg", "webp"]);

const BAD_IMAGE = "No pudimos leer la imagen. Usa un PNG, JPG o WebP de menos de 512 KB";

/**
 * Valida y normaliza lo que sube el dueno: el formato se decide por el CONTENIDO (no por la extension ni el
 * tipo declarado), se rechaza SVG (puede llevar scripts) y se vuelve a codificar como PNG de maximo 512 px sin
 * metadatos. Re-codificar tambien elimina cualquier carga oculta dentro del archivo original.
 */
export async function normalizeLogo(input: Buffer): Promise<Buffer> {
  if (input.length === 0 || input.length > MAX_LOGO_BYTES) throw new AppError("invalid", BAD_IMAGE);
  try {
    const img = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const meta = await img.metadata();
    if (!meta.format || !ALLOWED.has(meta.format)) throw new AppError("invalid", BAD_IMAGE);
    if ((meta.width ?? 0) < MIN_SIDE || (meta.height ?? 0) < MIN_SIDE) {
      throw new AppError("invalid", `El logo debe medir al menos ${MIN_SIDE} px por lado`);
    }
    return await img
      .rotate() // respeta la orientacion EXIF de fotos de celular
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("invalid", BAD_IMAGE);
  }
}
