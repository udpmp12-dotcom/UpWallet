"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireRole } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rate-limit";
import { refreshBrandInWallets } from "@/modules/wallet/service";
import { HEX_COLOR, isLogoScale } from "./brand";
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
