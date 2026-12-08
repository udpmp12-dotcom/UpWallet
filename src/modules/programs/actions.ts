"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { AppError } from "@/lib/errors";
import { programHasMovements } from "@/modules/transactions/service";
import { requireRole } from "@/lib/auth/permissions";
import type { FormState } from "@/modules/tenants/actions";
import { refreshProgramPasses } from "@/modules/wallet/service";
import { archiveProgram, createProgram, updateProgram } from "./service";
import { createProgramInput, updateProgramInput } from "./validators";

export type ProgramState = FormState & { id?: string };

export async function createProgramAction(_prev: FormState, formData: FormData): Promise<ProgramState> {
  const { tenantId } = await requireRole("owner");
  const parsed = createProgramInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos invalidos" };

  const id = await createProgram(tenantId, parsed.data);
  revalidatePath("/dashboard/cards");
  return { id };
}

export async function archiveProgramAction(programId: string): Promise<void> {
  const { tenantId } = await requireRole("owner");
  await archiveProgram(tenantId, programId);
  revalidatePath("/dashboard/cards");
}

/** `programId` llega ligado desde la pagina (bind); se edita solo dentro del negocio de la sesion. */
export async function updateProgramAction(programId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { tenantId } = await requireRole("owner");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(programId)) return { error: "Programa invalido" };
  const parsed = updateProgramInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos invalidos" };

  try {
    await updateProgram(tenantId, programId, parsed.data, { requiredLocked: await programHasMovements(tenantId, programId) });
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath("/dashboard/cards");
  after(() => refreshProgramPasses(tenantId, programId)); // los pases ya guardados toman el cambio
  return {};
}
