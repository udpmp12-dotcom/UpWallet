import { z } from "zod";
import { email, slug } from "@/modules/tenants/validators";

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, "3 a 30 caracteres: letras, numeros, . _ -");
const pin = z.string().regex(/^\d{6}$/, "El PIN debe tener 6 digitos");

export const ownerLoginInput = z.object({ email, password: z.string().min(1).max(128) });

export const staffLoginInput = z.object({ tenantSlug: slug, username, pin });

export const createStaffInput = z.object({ name: z.string().trim().min(2).max(80), username, pin });
export type CreateStaffInput = z.infer<typeof createStaffInput>;

export const forgotInput = z.object({ email });
