"use client";
import { useActionState } from "react";
import { forgotPasswordAction, type ForgotState } from "@/modules/staff/actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(forgotPasswordAction, {});
  if (state.sent) {
    return (
      <p role="status" className="notice">
        <span>
          <strong>Listo.</strong> Si ese email está registrado, te enviamos un enlace que dura 1 hora. Revisa también tu carpeta de spam.
        </span>
      </p>
    );
  }
  return (
    <form action={action} className="form-panel">
      <label className="field">
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" className="primary wide" disabled={pending}>
        {pending ? "Un momento…" : "Enviarme el enlace"}
      </button>
    </form>
  );
}
