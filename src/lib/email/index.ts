import "server-only";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

export type Email = { to: string; subject: string; text: string; html: string };

export const emailConfigured = () => Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

/**
 * Envia un correo con Resend (API REST, sin dependencias). Nunca lanza: un correo que no sale no debe tumbar la accion
 * que lo pidio (ni revelar por un error si una cuenta existe). Devuelve si Resend lo acepto.
 * Sin configuracion no se envia nada; solo se avisa en el log (sin direccion ni contenido: lleva enlaces secretos).
 */
export async function sendEmail(mail: Email): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    logger.warn("correo: Resend no esta configurado, no se envio", { subject: mail.subject });
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) logger.error("correo: Resend rechazo el envio", { status: res.status });
    return res.ok;
  } catch (e) {
    logger.error("correo: fallo el envio", { error: e instanceof Error ? e.message : String(e) });
    return false;
  }
}
