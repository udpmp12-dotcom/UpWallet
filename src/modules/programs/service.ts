import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { withTenant } from "@/lib/db/tenant-context";
import { programs, type Program } from "./schema";
import { stampsRules, type CreateProgramInput, type UpdateProgramInput } from "./validators";
import { AppError } from "@/lib/errors";

/** Las reglas viven en JSONB: se validan tambien al leer, por si una migracion o un bug las dejo mal. */
function parse(row: Program) {
  return { ...row, rules: stampsRules.parse(row.rules) };
}
export type ProgramView = ReturnType<typeof parse>;

export async function createProgram(tenantId: string, input: CreateProgramInput) {
  const rules = stampsRules.parse({
    stampsRequired: input.stampsRequired,
    rewardName: input.rewardName,
    cooldownMinutes: input.cooldownMinutes,
    headline: input.headline,
    footer: input.footer,
  });
  // `rules` ya incluye los valores por defecto (p. ej. cooldownMinutes)
  const [row] = await withTenant(tenantId, (tx) =>
    tx.insert(programs).values({ tenantId, type: "stamps", name: input.name, rules }).returning({ id: programs.id }),
  );
  return row!.id;
}

export async function listPrograms(tenantId: string): Promise<ProgramView[]> {
  const rows = await withTenant(tenantId, (tx) => tx.select().from(programs).orderBy(desc(programs.createdAt)));
  return rows.map(parse);
}

export async function getProgram(tenantId: string, programId: string): Promise<ProgramView | null> {
  const [row] = await withTenant(tenantId, (tx) => tx.select().from(programs).where(eq(programs.id, programId)));
  return row ? parse(row) : null;
}

/** Programa activo mas reciente: el que ofrece la pagina publica de alta. */
export async function getActiveProgram(tenantId: string): Promise<ProgramView | null> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(programs)
      .where(eq(programs.status, "active"))
      .orderBy(desc(programs.createdAt))
      .limit(1),
  );
  return row ? parse(row) : null;
}

export async function archiveProgram(tenantId: string, programId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(programs)
      .set({ status: "archived" })
      .where(and(eq(programs.id, programId), eq(programs.status, "active"))),
  );
}

/**
 * Edita un programa. Nombre, premio y cooldown cambian libremente. El numero de sellos NO puede cambiar si el
 * programa ya tiene movimientos (`requiredLocked`): subirlo le quitaria su premio a quien ya lo gano, y bajarlo
 * cambiaria lo que prometimos a quien ya junto sellos. En ese caso se archiva y se crea un programa nuevo.
 */
export async function updateProgram(
  tenantId: string,
  programId: string,
  input: UpdateProgramInput,
  opts: { requiredLocked: boolean },
) {
  const program = await getProgram(tenantId, programId);
  if (!program) throw new AppError("not_found", "Programa no encontrado");

  const nextRequired = input.stampsRequired ?? program.rules.stampsRequired;
  if (opts.requiredLocked && nextRequired !== program.rules.stampsRequired) {
    throw new AppError(
      "invalid",
      "Este programa ya tiene sellos registrados, asi que no se puede cambiar su numero de sellos. Archivalo y crea uno nuevo",
    );
  }

  const rules = stampsRules.parse({
    stampsRequired: nextRequired,
    rewardName: input.rewardName,
    cooldownMinutes: input.cooldownMinutes,
    headline: input.headline,
    footer: input.footer,
  });
  // updatedAt: los pases de Wallet ya guardados deben enterarse de que la tarjeta cambio (ver auth_wallet_updates)
  await withTenant(tenantId, (tx) =>
    tx.update(programs).set({ name: input.name, rules, updatedAt: new Date() }).where(eq(programs.id, programId)),
  );
}
