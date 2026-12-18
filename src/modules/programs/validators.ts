import { z } from "zod";
import { MAX_STAMPS, MIN_STAMPS } from "@/lib/card-layout";
import { DEFAULT_STAMP, STAMP_IDS } from "@/lib/stamps";

const stampInput = z.enum(STAMP_IDS, { message: "Sello invalido" });
const stampsInput = z.coerce.number().int().min(MIN_STAMPS, `Minimo ${MIN_STAMPS} visitas`).max(MAX_STAMPS, `Maximo ${MAX_STAMPS} visitas`);

// Reglas por tipo de programa. Hoy solo "stamps"; al agregar puntos/cashback esto pasa a ser una union por `type`.
export const stampsRules = z.object({
  // Lo guardado puede llegar a 50 (programas anteriores al limite de 12): al LEER no se rechazan; las altas y ediciones si
  stampsRequired: z.number().int().min(2).max(50),
  rewardName: z.string().trim().min(2).max(80),
  // Sello de las casillas llenas; si falta o ya no existe, la estrella de siempre
  stamp: z.enum(STAMP_IDS).catch(DEFAULT_STAMP),
  // Antifraude: minutos minimos entre dos sellos a la misma tarjeta (0 = sin limite)
  cooldownMinutes: z.number().int().min(0).max(1440).default(5),
});
export type StampsRules = z.infer<typeof stampsRules>;

export const createProgramInput = z.object({
  name: z.string().trim().min(2).max(80),
  stampsRequired: stampsInput,
  rewardName: z.string().trim().min(2).max(80),
  stamp: stampInput.optional(),
  cooldownMinutes: z.coerce.number().int().min(0, "Minimo 0 minutos").max(1440, "Maximo 1440 minutos (24 h)").default(5),
});
export type CreateProgramInput = z.infer<typeof createProgramInput>;

export const updateProgramInput = z.object({
  name: z.string().trim().min(2).max(80),
  rewardName: z.string().trim().min(2).max(80),
  cooldownMinutes: z.coerce.number().int().min(0, "Minimo 0 minutos").max(1440, "Maximo 1440 minutos (24 h)"),
  // Ausente cuando el formulario no lo ofrece (programa con movimientos)
  stampsRequired: stampsInput.optional(),
  stamp: stampInput.optional(),
});
export type UpdateProgramInput = z.infer<typeof updateProgramInput>;
