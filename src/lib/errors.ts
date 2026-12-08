/** Error esperado de negocio; el mensaje es seguro de mostrar al usuario. */
export class AppError extends Error {
  constructor(
    public readonly code:
      | "slug_taken"
      | "email_taken"
      | "username_taken"
      | "phone_taken"
      | "no_program"
      | "not_found"
      | "limit_reached"
      | "cooldown"
      | "reward_ready"
      | "no_reward"
      | "forbidden"
      | "invalid",
    message: string,
  ) {
    super(message);
  }
}

/** Violacion de unicidad de Postgres (23505). */
export function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}
