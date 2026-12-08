import { ctx } from "./request-context";

/** Inicia sesion (cookie simulada) como el dueno de un negocio. */
export async function asOwner(t: { tenantId: string; ownerId: string }) {
  const { createSession } = await import("@/lib/auth/session");
  ctx.cookies.clear();
  await createSession({ tenantId: t.tenantId, staffId: t.ownerId, role: "owner" });
}

export async function asStaff(tenantId: string, staffId: string) {
  const { createSession } = await import("@/lib/auth/session");
  ctx.cookies.clear();
  await createSession({ tenantId, staffId, role: "staff" });
}

export const logout = () => ctx.cookies.clear();

export function form(fields: Record<string, string | Blob>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}
