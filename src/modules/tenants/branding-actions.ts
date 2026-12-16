"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireRole } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rate-limit";
import { composeLogo } from "@/modules/wallet/logo-adapt";
import { logoAiAvailable, planLogo } from "@/modules/wallet/logo-ai";
import { tidyLogo } from "@/modules/wallet/logo-clean";
import { refreshBrandInWallets } from "@/modules/wallet/service";
import { HEX_COLOR, isLogoScale } from "./brand";
import { normalizeLogo } from "./logo";
import { deleteLogo, saveLogo, setBrandColor, setLogoScale } from "./service";

export type BrandState = { error?: string; saved?: boolean };

/** Color, logo y tamano del logo en un solo formulario. El tenant sale de la sesion del dueno, nunca del formulario. */
export async function saveBrandAction(_prev: BrandState, formData: FormData): Promise<BrandState> {
  const { tenantId } = await requireRole("owner");
  if (!(await rateLimit(`brand:${tenantId}`, 30, 3600_000))) return { error: "Demasiados cambios. Intenta mas tarde" };

  const color = String(formData.get("color") ?? "");
  if (!HEX_COLOR.test(color)) return { error: "Color invalido" };

  // El tamano es opcional (otros formularios solo mandan color y logo)
  const rawScale = formData.get("logoScale");
  const scale = rawScale === null || rawScale === "" ? null : Number(rawScale);
  if (scale !== null && !isLogoScale(scale)) return { error: "Tamano de logo invalido" };

  try {
    const file = formData.get("logo");
    // Sin archivo elegido el navegador manda un File vacio: solo cambia el color
    if (file instanceof File && file.size > 0) await saveLogo(tenantId, Buffer.from(await file.arrayBuffer()));
    await setBrandColor(tenantId, color);
    if (scale !== null) await setLogoScale(tenantId, scale);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath("/dashboard/cards");
  after(() => refreshBrandInWallets(tenantId)); // los pases ya guardados toman la marca nueva
  return { saved: true };
}

export async function removeLogoAction(): Promise<void> {
  const { tenantId } = await requireRole("owner");
  await deleteLogo(tenantId);
  revalidatePath("/dashboard/cards");
  after(() => refreshBrandInWallets(tenantId));
}

export type PrepareLogoState = { error?: string; png?: string; note?: string; adapted?: boolean };

/**
 * Prepara el logo para Wallet SIN guardarlo: devuelve una vista previa (data URL) para que el dueno decida.
 * "tidy" (gratis): quita el fondo blanco y los margenes. "ai": ademas un modelo de OpenAI lee el logo y dice donde esta
 * cada pieza (simbolo, nombre, frase) para ponerlas en una fila horizontal; el recorte lo hacemos nosotros, no se redibuja.
 * Si la IA no esta configurada o falla, cae a "tidy" y lo dice.
 */
export async function prepareLogoAction(formData: FormData): Promise<PrepareLogoState> {
  const { tenantId } = await requireRole("owner");
  const ai = formData.get("mode") === "ai";
  if (!(await rateLimit(`${ai ? "logo-ai" : "logo-prep"}:${tenantId}`, ai ? 10 : 60, 3600_000))) {
    return { error: "Demasiados intentos. Prueba de nuevo en un rato" };
  }
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Elige primero tu logo" };

  try {
    const png = await normalizeLogo(Buffer.from(await file.arrayBuffer()));
    let out: Buffer | null = null;
    let adapted = false;
    let note = "Quitamos el fondo blanco y los margenes para que el logo se vea lo mas grande posible.";
    if (ai) {
      const plan = logoAiAvailable() ? await planLogo(png) : null;
      out = plan ? await composeLogo(png, plan.parts) : null;
      if (out) {
        adapted = true;
        note = plan!.note || "Acomodamos tu logo en una sola fila.";
      } else note = "No pudimos acomodarlo con IA esta vez; solo quitamos el fondo blanco y los margenes.";
    }
    out ??= await tidyLogo(png);
    return { png: `data:image/png;base64,${out.toString("base64")}`, note, adapted };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}
