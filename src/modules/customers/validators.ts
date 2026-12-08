import { z } from "zod";
import { email } from "@/modules/tenants/validators";

/** Telefono como solo digitos (10 a 15). El formato visual es asunto de la UI. */
const phone = z
  .string()
  .transform((s) => s.replace(/\D/g, ""))
  .pipe(z.string().regex(/^\d{10,15}$/, "Telefono invalido (10 a 15 digitos)"));

export const claimCardInput = z.object({
  name: z.string().trim().min(2, "Escribe tu nombre").max(80),
  phone,
  // Campo opcional: vacio => undefined
  email: z.preprocess((v) => (v === "" ? undefined : v), email.optional()),
  // Consentimiento explicito: la casilla debe venir marcada
  consent: z.literal("on", "Debes aceptar para crear tu tarjeta"),
});
export type ClaimCardInput = z.infer<typeof claimCardInput>;
