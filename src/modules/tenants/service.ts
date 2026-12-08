import "server-only";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { hashSecret } from "@/lib/auth/password";
import { db } from "@/lib/db/client";
import { withTenant } from "@/lib/db/tenant-context";
import { AppError, isUniqueViolation } from "@/lib/errors";
import { staff } from "@/modules/staff/schema";
import { brandFrom, DEFAULT_BRAND_COLOR, HEX_COLOR, isLogoScale, type Brand } from "./brand";
import { normalizeLogo } from "./logo";
import { tenantLogos, tenants } from "./schema";
import type { SignupInput } from "./validators";

/** Resuelve un slug publico a tenant id (funcion SECURITY DEFINER: se necesita antes de conocer el tenant). */
export async function getTenantIdBySlug(slug: string): Promise<string | null> {
  const rows = await db.execute(sql`select auth_tenant_id_by_slug(${slug}) as id`);
  return (rows[0] as { id: string | null } | undefined)?.id ?? null;
}

export async function getTenant(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const [t] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
    return t ?? null;
  });
}

/** Color, tamano y version del logo (sin cargar el binario). `logoVersion` sirve para invalidar caches. */
export async function getBrand(tenantId: string): Promise<Brand> {
  return withTenant(tenantId, async (tx) => {
    const [t] = await tx.select({ color: tenants.brandColor, logoScale: tenants.logoScale }).from(tenants).where(eq(tenants.id, tenantId));
    const [logo] = await tx.select({ updatedAt: tenantLogos.updatedAt }).from(tenantLogos);
    return brandFrom(t?.color ?? DEFAULT_BRAND_COLOR, logo?.updatedAt ?? null, t?.logoScale);
  });
}

export async function setBrandColor(tenantId: string, color: string) {
  if (!HEX_COLOR.test(color)) throw new AppError("invalid", "Color invalido");
  const next = color.toLowerCase();
  // brandUpdatedAt solo se mueve si el color cambio de verdad: guardar el formulario sin tocarlo no debe refrescar todos los pases
  await withTenant(tenantId, (tx) =>
    tx
      .update(tenants)
      .set({ brandColor: next, brandUpdatedAt: sql`case when ${tenants.brandColor} is distinct from ${next} then now() else ${tenants.brandUpdatedAt} end` })
      .where(eq(tenants.id, tenantId)),
  );
}

/** Tamano del logo (% del maximo, ver brand.ts). Igual que el color: solo refresca los pases si cambio de verdad. */
export async function setLogoScale(tenantId: string, scale: number) {
  if (!isLogoScale(scale)) throw new AppError("invalid", "Tamano de logo invalido");
  await withTenant(tenantId, (tx) =>
    tx
      .update(tenants)
      .set({ logoScale: scale, brandUpdatedAt: sql`case when ${tenants.logoScale} is distinct from ${scale} then now() else ${tenants.brandUpdatedAt} end` })
      .where(eq(tenants.id, tenantId)),
  );
}

/** Guarda el logo del negocio (normalizado a PNG por normalizeLogo). */
export async function saveLogo(tenantId: string, upload: Buffer) {
  const png = await normalizeLogo(upload);
  await withTenant(tenantId, async (tx) => {
    await tx
      .insert(tenantLogos)
      .values({ tenantId, png })
      .onConflictDoUpdate({ target: tenantLogos.tenantId, set: { png, updatedAt: new Date() } });
    await tx.update(tenants).set({ brandUpdatedAt: new Date() }).where(eq(tenants.id, tenantId));
  });
}

export async function deleteLogo(tenantId: string) {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(tenantLogos).where(eq(tenantLogos.tenantId, tenantId));
    await tx.update(tenants).set({ brandUpdatedAt: new Date() }).where(eq(tenants.id, tenantId));
  });
}

export async function getLogo(tenantId: string): Promise<{ png: Buffer; updatedAt: Date } | null> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx.select({ png: tenantLogos.png, updatedAt: tenantLogos.updatedAt }).from(tenantLogos),
  );
  return row ?? null;
}

/** Alta de un negocio con su primer owner, en una sola transaccion. */
export async function createTenantWithOwner(input: SignupInput): Promise<{ tenantId: string; staffId: string }> {
  // El id se genera aqui para fijarlo como tenant de la transaccion: las politicas RLS
  // aceptan el INSERT porque id = app.tenant_id, sin necesitar un rol privilegiado.
  const tenantId = randomUUID();
  const secretHash = await hashSecret(input.password);

  try {
    return await withTenant(tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: input.slug, name: input.tenantName });
      const [owner] = await tx
        .insert(staff)
        .values({ tenantId, role: "owner", name: input.ownerName, email: input.email, secretHash })
        .returning({ id: staff.id });
      return { tenantId, staffId: owner!.id };
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      // Mensaje generico: no confirmar si fue el slug o el email
      throw new AppError("slug_taken", "El negocio o el email ya estan registrados");
    }
    throw e;
  }
}
