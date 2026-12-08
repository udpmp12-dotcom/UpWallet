/**
 * Validar el entorno al arrancar hace que una configuracion invalida (falta un secreto, un grupo de wallet o
 * Stripe a medias) tumbe el proceso al iniciar, en vez de dejar un servidor "vivo" que responde 500 a todo.
 * En desarrollo solo se avisa para no cerrar `next dev`.
 */
try {
  await import("@/lib/env");
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  if (process.env.NODE_ENV === "production") process.exit(1);
}

export {};
