"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/permissions";
import { createSession, destroySession } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email";
import { AppError } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { passwordInput } from "@/modules/tenants/validators";
import type { FormState } from "@/modules/tenants/actions";
import { createPasswordReset, resetEmail, resetPassword } from "./password-reset";
import { authenticateOwner, authenticateStaff, createStaff, setStaffActive } from "./service";
import { createStaffInput, forgotInput, ownerLoginInput, staffLoginInput } from "./validators";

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

export type ForgotState = { error?: string; sent?: boolean };

/** Pide el enlace para cambiar la contrasena. La respuesta es la misma exista o no la cuenta (no revela quien esta registrado). */
export async function forgotPasswordAction(_prev: ForgotState, formData: FormData): Promise<ForgotState> {
  const parsed = forgotInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Escribe un email valido" };
  const { email } = parsed.data;

  const ip = await clientIp();
  if (!(await rateLimit(`forgot-ip:${ip}`, 10, 3600_000)) || !(await rateLimit(`forgot:${email}`, 3, 3600_000))) {
    return { error: "Demasiados intentos. Prueba de nuevo en un rato" };
  }

  // El correo se manda despues de responder: asi el tiempo no delata si la cuenta existe
  after(async () => {
    const reset = await createPasswordReset(email);
    if (reset) await sendEmail(resetEmail(email, reset.token));
  });
  return { sent: true };
}

export async function resetPasswordAction(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await rateLimit(`reset-ip:${await clientIp()}`, 20, 3600_000))) return { error: "Demasiados intentos. Prueba de nuevo en un rato" };

  const password = passwordInput.safeParse(formData.get("password"));
  if (!password.success) return { error: password.error.issues[0]?.message ?? "Contraseña invalida" };
  if (formData.get("confirm") !== password.data) return { error: "Las contraseñas no coinciden" };

  if (!(await resetPassword(token, password.data))) return { error: "Este enlace ya no sirve. Pide uno nuevo" };
  redirect("/login?cambiada=1");
}
