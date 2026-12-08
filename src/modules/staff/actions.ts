"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/permissions";
import { createSession, destroySession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import type { FormState } from "@/modules/tenants/actions";
import { authenticateOwner, authenticateStaff, createStaff, setStaffActive } from "./service";
import { createStaffInput, ownerLoginInput, staffLoginInput } from "./validators";

// Mensaje unico para cualquier fallo de login: no revelar si el usuario existe o esta bloqueado
const BAD_CREDENTIALS = "Credenciales invalidas";

export async function loginOwnerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ownerLoginInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: BAD_CREDENTIALS };

  const auth = await authenticateOwner(parsed.data.email, parsed.data.password);
  if (!auth) return { error: BAD_CREDENTIALS };

  await createSession(auth);
  redirect("/dashboard");
}

export async function loginStaffAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = staffLoginInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: BAD_CREDENTIALS };

  const auth = await authenticateStaff(parsed.data.tenantSlug, parsed.data.username, parsed.data.pin);
  if (!auth) return { error: BAD_CREDENTIALS };

  await createSession(auth);
  redirect("/scan");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

export async function createStaffAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { tenantId } = await requireRole("owner");
  const parsed = createStaffInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos invalidos" };

  try {
    await createStaff(tenantId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath("/dashboard/staff");
  return {};
}

export async function setStaffActiveAction(staffId: string, active: boolean): Promise<FormState> {
  const { tenantId } = await requireRole("owner");
  try {
    await setStaffActive(tenantId, staffId, active);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath("/dashboard/staff");
  return {};
}
