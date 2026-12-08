import type { StampsRules } from "./validators";

// Textos de la tarjeta: el negocio puede escribir los suyos; si no, estos. Modulo puro (lo usan la web y el pase).
const DEFAULT_HEADLINE = "Tu próxima recompensa";

/** Titular (2 lineas). */
export const headlineOf = (rules: Pick<StampsRules, "headline">) => rules.headline?.trim() || DEFAULT_HEADLINE;

/** Pie (1 linea). `{n}` = visitas necesarias. */
export function footerOf(rules: Pick<StampsRules, "footer" | "stampsRequired" | "rewardName">): string {
  const custom = rules.footer?.trim();
  const text = custom || `{n} visitas · ${rules.rewardName}`;
  return text.replaceAll("{n}", String(rules.stampsRequired));
}
