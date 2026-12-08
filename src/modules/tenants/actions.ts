"use server";
import { redirect } from "next/navigation";
import { createSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { createTenantWithOwner } from "./service";
import { signupInput } from "./validators";

export type FormState = { error?: string };

export async function signupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signupInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos invalidos" };

  try {
    const { tenantId, staffId } = await createTenantWithOwner(parsed.data);
    await createSession({ tenantId, staffId, role: "owner" });
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  redirect("/dashboard");
}
