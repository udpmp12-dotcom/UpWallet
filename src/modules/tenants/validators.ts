import { z } from "zod";

const RESERVED_SLUGS = ["admin", "api", "app", "c", "dashboard", "login", "logout", "scan", "signup", "www"];

export const email = z.string().trim().toLowerCase().pipe(z.email());

export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/, "Solo letras, numeros y guiones (3 a 40 caracteres)")
  .refine((s) => !RESERVED_SLUGS.includes(s), "Ese nombre no esta disponible");

export const passwordInput = z.string().min(10, "Minimo 10 caracteres").max(128);

export const signupInput = z.object({
  tenantName: z.string().trim().min(2).max(80),
  slug,
  ownerName: z.string().trim().min(2).max(80),
  email,
  password: passwordInput,
});
export type SignupInput = z.infer<typeof signupInput>;
