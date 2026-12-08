import "server-only";
import { redirect } from "next/navigation";
import { getSession, type Session } from "./session";

type Role = Session["role"];

/**
 * Punto unico de autorizacion. Llamar al inicio de TODA action y pagina protegida;
 * ocultar un boton en la UI no es seguridad.
 */
export async function requireRole(...allowed: Role[]): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!allowed.includes(session.role)) redirect("/login");
  return session;
}
