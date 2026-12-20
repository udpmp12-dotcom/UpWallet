"use client";
import { useActionState, useState, type ReactNode } from "react";

type State = { error?: string };
type Field = {
  name: string;
  label: ReactNode;
  type?: string;
  autoComplete?: string;
  inputMode?: "numeric";
  required?: boolean; // por defecto true
  defaultValue?: string; // valor inicial (los valores ya enviados en esta sesion tienen prioridad)
  min?: number;
  max?: number;
  hint?: string; // texto de ayuda debajo del campo
  placeholder?: string;
};

export function ActionForm({
  action,
  fields,
  submit,
  belowFields,
  afterSubmit,
}: {
  action: (prev: State, formData: FormData) => Promise<State>;
  fields: Field[];
  submit: string;
  belowFields?: ReactNode; // enlace auxiliar entre los campos y el boton (ej. "¿Olvidaste tu contraseña?")
  afterSubmit?: ReactNode; // nota debajo del boton (ej. aceptacion de terminos)
}) {
  // React 19 vacia el formulario tras cada envio; se conservan los campos no secretos
  const [kept, setKept] = useState<Record<string, string>>({});
  const [state, formAction, pending] = useActionState(async (prev: State, formData: FormData) => {
    const secret = new Set(fields.filter((f) => f.type === "password").map((f) => f.name));
    setKept(
      Object.fromEntries(
        [...formData].filter(([k, v]) => typeof v === "string" && !secret.has(k)) as [string, string][],
      ),
    );
    return action(prev, formData);
  }, {});

  return (
    <form action={formAction} className="form-panel">
      {fields.map((f) =>
        f.type === "checkbox" ? (
          <label key={f.name} className="field check">
            <input name={f.name} type="checkbox" required={f.required ?? true} defaultChecked={kept[f.name] === "on"} />{" "}
            {f.label}
          </label>
        ) : (
          <label key={f.name} className="field">
            {f.label}
            <input
              name={f.name}
              defaultValue={kept[f.name] ?? f.defaultValue}
              min={f.min}
              max={f.max}
              type={f.type ?? "text"}
              autoComplete={f.autoComplete}
              inputMode={f.inputMode}
              placeholder={f.placeholder}
              required={f.required ?? true}
            />
            {f.hint && <span className="hint-line">{f.hint}</span>}
          </label>
        ),
      )}
      {belowFields && <div className="form-aux">{belowFields}</div>}
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" className="primary wide" disabled={pending}>
        {pending ? "Un momento…" : submit}
      </button>
      {afterSubmit && <p className="form-note">{afterSubmit}</p>}
    </form>
  );
}
