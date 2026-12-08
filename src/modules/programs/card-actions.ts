"use server";
import { redirect } from "next/navigation";
import { saveBrandAction } from "@/modules/tenants/branding-actions";
import { createProgramAction, updateProgramAction } from "./actions";

export type CardState = { error?: string; saved?: boolean };

/**
 * La pantalla "Tarjetas" guarda programa y marca (logo + color) con un solo boton. Cada parte valida y autoriza por su
 * cuenta (rol de dueno, tenant de la sesion), asi que aqui solo se encadenan. El programa va primero: sus errores son
 * de captura y el logo es lo que mas falla; si el logo falla, el programa ya quedo guardado y el mensaje lo dice.
 */
export async function createCardAction(_prev: CardState, formData: FormData): Promise<CardState> {
  const program = await createProgramAction({}, formData);
  if (program.error || !program.id) return { error: program.error ?? "No se pudo crear la tarjeta" };

  const brand = await saveBrandAction({}, formData);
  if (brand.error) return { error: `Tarjeta creada, pero el logo o color no se guardo: ${brand.error}` };
  redirect(`/dashboard/cards?p=${program.id}&creada=1`);
}

export async function updateCardAction(programId: string, _prev: CardState, formData: FormData): Promise<CardState> {
  const program = await updateProgramAction(programId, {}, formData);
  if (program.error) return { error: program.error };

  const brand = await saveBrandAction({}, formData);
  if (brand.error) return { error: `Los datos de la tarjeta se guardaron, pero el logo o color no: ${brand.error}` };
  return { saved: true };
}
