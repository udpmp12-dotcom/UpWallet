"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/permissions";
import { saveBrandAction } from "@/modules/tenants/branding-actions";
import { getBrand } from "@/modules/tenants/service";
import { createProgramAction, updateProgramAction } from "./actions";

export type CardState = { error?: string; saved?: boolean };

/** El logo es obligatorio: debe venir uno en el formulario o el negocio ya tenerlo guardado. null = todo bien. */
async function logoMissing(formData: FormData): Promise<string | null> {
  const { tenantId } = await requireRole("owner"); // quien no es dueno va a /login antes que cualquier otro error
  const file = formData.get("logo");
  if (file instanceof File && file.size > 0) return null;
  return (await getBrand(tenantId)).logoVersion ? null : "Sube tu logo para guardar la tarjeta";
}

/**
 * La pantalla "Tarjetas" guarda programa y marca (logo + color) con un solo boton. Cada parte valida y autoriza por su
 * cuenta (rol de dueno, tenant de la sesion), asi que aqui solo se encadenan. El programa va primero: sus errores son
 * de captura y el logo es lo que mas falla; si el logo falla, el programa ya quedo guardado y el mensaje lo dice.
 */
export async function createCardAction(_prev: CardState, formData: FormData): Promise<CardState> {
  const noLogo = await logoMissing(formData);
  if (noLogo) return { error: noLogo };
  const program = await createProgramAction({}, formData);
  if (program.error || !program.id) return { error: program.error ?? "No se pudo crear la tarjeta" };

  const brand = await saveBrandAction({}, formData);
  if (brand.error) return { error: `Tarjeta creada, pero el logo o color no se guardo: ${brand.error}` };
  redirect(`/dashboard/cards?p=${program.id}&creada=1`);
}

export async function updateCardAction(programId: string, _prev: CardState, formData: FormData): Promise<CardState> {
  const noLogo = await logoMissing(formData);
  if (noLogo) return { error: noLogo };
  const program = await updateProgramAction(programId, {}, formData);
  if (program.error) return { error: program.error };

  const brand = await saveBrandAction({}, formData);
  if (brand.error) return { error: `Los datos de la tarjeta se guardaron, pero el logo o color no: ${brand.error}` };
  return { saved: true };
}
