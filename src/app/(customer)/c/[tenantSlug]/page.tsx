import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ui/action-form";
import { claimCardAction } from "@/modules/customers/actions";
import { getActiveProgram } from "@/modules/programs/service";
import { BrandHeader } from "@/components/customer/brand-header";
import { getBrand, getTenant, getTenantIdBySlug } from "@/modules/tenants/service";

export default async function ClaimPage({ params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  const tenantId = await getTenantIdBySlug(tenantSlug);
  if (!tenantId) notFound();

  const [tenant, program, brand] = await Promise.all([getTenant(tenantId), getActiveProgram(tenantId), getBrand(tenantId)]);
  if (!tenant) notFound();

  return (
    <div className="cust">
      <main>
        <BrandHeader name={tenant.name} slug={tenantSlug} brand={brand} />
        <section className="panel">
          {program ? (
            <>
              <p>
                Junta {program.rules.stampsRequired} visitas y llévate: <strong>{program.rules.rewardName}</strong>
              </p>
              <ActionForm
                action={claimCardAction.bind(null, tenantSlug)}
                submit="Obtener mi tarjeta"
                fields={[
                  { name: "name", label: "Tu nombre", autoComplete: "name" },
                  { name: "phone", label: "Teléfono", type: "tel", autoComplete: "tel" },
                  { name: "email", label: "Email (opcional)", type: "email", autoComplete: "email", required: false },
                  {
                    name: "consent",
                    type: "checkbox",
                    label: `Acepto que ${tenant.name} guarde mi nombre y teléfono para mi tarjeta de lealtad`,
                  },
                ]}
              />
            </>
          ) : (
            <p>Este negocio aún no tiene una tarjeta activa.</p>
          )}
        </section>
      </main>
    </div>
  );
}
