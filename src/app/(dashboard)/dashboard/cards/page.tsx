import Link from "next/link";
import { CardDesigner } from "@/components/dashboard/card-designer";
import { Icon } from "@/components/ui/icon";
import { requireRole } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { archiveProgramAction } from "@/modules/programs/actions";
import { listPrograms } from "@/modules/programs/service";
import { removeLogoAction } from "@/modules/tenants/branding-actions";
import { getBrand, getTenant } from "@/modules/tenants/service";
import { programHasMovements } from "@/modules/transactions/service";

type Search = { p?: string; nueva?: string; creada?: string };

export default async function CardsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { tenantId } = await requireRole("owner");
  const sp = await searchParams;
  const [tenant, brand, programs] = await Promise.all([getTenant(tenantId), getBrand(tenantId), listPrograms(tenantId)]);
  if (!tenant) return null;

  const creating = sp.nueva === "1" || programs.length === 0;
  // La tarjeta que reciben los clientes nuevos: la activa mas reciente (listPrograms viene de la mas nueva a la mas vieja)
  const current = programs.find((p) => p.status === "active");
  const selected = creating ? null : (programs.find((p) => p.id === sp.p) ?? current ?? programs[0]!);
  const stampsLocked = selected ? await programHasMovements(tenantId, selected.id) : false;
  const logoSrc = brand.logoVersion ? `/api/brand/${tenant.slug}/logo?v=${brand.logoVersion}` : null;
  const publicUrl = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/c/${tenant.slug}`;

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Tarjetas</h1>
          <p>Diseña la tarjeta de lealtad que reciben tus clientes.</p>
        </div>
        {!creating && (
          <Link href="/dashboard/cards?nueva=1" className="btn-link">
            <Icon name="card" size={18} />
            Nueva tarjeta
          </Link>
        )}
      </div>

      {sp.creada === "1" && (
        <p role="status" className="notice">
          <Icon name="check" size={18} />
          <span>
            <strong>Tarjeta creada.</strong> Ya puedes compartir tu enlace con tus clientes.
          </span>
        </p>
      )}

      {programs.length > 0 && (
        <nav aria-label="Tus tarjetas" className="toggle tabs">
          {programs.map((p) => (
            <Link key={p.id} href={`/dashboard/cards?p=${p.id}`} aria-current={selected?.id === p.id ? "true" : undefined}>
              {p.name}
              {(p.status === "archived" || p.id === current?.id) && <span className="count">{p.status === "archived" ? "archivada" : "activa"}</span>}
            </Link>
          ))}
          {creating && (
            <Link href="/dashboard/cards?nueva=1" aria-current="true">
              Nueva tarjeta
            </Link>
          )}
        </nav>
      )}
      {programs.length > 1 && !creating && <p className="muted hint-top">Los clientes nuevos reciben la tarjeta activa más reciente.</p>}

      <CardDesigner
        key={selected?.id ?? "nueva"}
        program={selected ? { id: selected.id, name: selected.name, rewardName: selected.rules.rewardName, stampsRequired: selected.rules.stampsRequired, cooldownMinutes: selected.rules.cooldownMinutes, headline: selected.rules.headline, footer: selected.rules.footer } : null}
        stampsLocked={stampsLocked}
        businessName={tenant.name}
        initialColor={brand.color}
        initialLogoScale={brand.logoScale}
        logoSrc={logoSrc}
        aiEnabled={Boolean(env.OPENAI_API_KEY)}
      />

      <section className="panel" aria-labelledby="h-enlace" style={{ marginTop: 16 }}>
        <h2 id="h-enlace" className="panel-title">
          Enlace para tus clientes
        </h2>
        <p>
          Compártelo o ponlo en tu mostrador para que se registren: <code>{publicUrl}</code>
        </p>
        {(logoSrc || selected?.status === "active") && (
          <div className="actions-row">
            {logoSrc && (
              <form action={removeLogoAction}>
                <button type="submit" className="secondary">
                  Quitar logo
                </button>
              </form>
            )}
            {selected?.status === "active" && (
              <form action={archiveProgramAction.bind(null, selected.id)}>
                <button type="submit" className="secondary">
                  Archivar esta tarjeta
                </button>
              </form>
            )}
          </div>
        )}
        <p className="muted hint" style={{ margin: 0 }}>
          Los pases de Wallet que tus clientes ya guardaron toman los cambios en su siguiente sello o canje. Archivar una tarjeta no borra los sellos de nadie.
        </p>
      </section>
    </main>
  );
}
