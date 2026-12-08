import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveQr } from "@/components/customer/live-qr";
import { getCardByToken, issueCardQr } from "@/modules/customers/service";
import { footerOf, headlineOf } from "@/modules/programs/copy";
import { getProgram } from "@/modules/programs/service";
import { CardView } from "@/components/customer/stamp-card";
import { getBrand, getTenant, getTenantIdBySlug } from "@/modules/tenants/service";
import { getBalance } from "@/modules/transactions/service";
import { googleSaveUrl, walletAvailability } from "@/modules/wallet/service";

// El enlace contiene la credencial del cliente: que no se indexe
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function CardPage({ params }: { params: Promise<{ tenantSlug: string; token: string }> }) {
  const { tenantSlug, token } = await params;
  const tenantId = await getTenantIdBySlug(tenantSlug);
  if (!tenantId) notFound();

  const card = await getCardByToken(tenantId, token);
  if (!card) notFound();

  const [tenant, program, balance, brand] = await Promise.all([
    getTenant(tenantId),
    getProgram(tenantId, card.programId),
    getBalance(tenantId, card.cardId),
    getBrand(tenantId),
  ]);
  if (!tenant || !program) notFound();

  const wallet = walletAvailability();
  const googleUrl = wallet.google ? await googleSaveUrl(tenantId, card.cardId) : null;
  const required = program.rules.stampsRequired;
  const logoSrc = brand.logoVersion ? `/api/brand/${tenantSlug}/logo?v=${brand.logoVersion}` : null;
  return (
    <div className="cust">
      <main>
        <CardView
          brand={{ color: brand.color, textColor: brand.textColor, logoSrc, logoScale: brand.logoScale }}
          businessName={tenant.name}
          headline={headlineOf(program.rules)}
          footer={footerOf(program.rules)}
          customerName={card.customerName}
          balance={balance}
          required={required}
          titleAs="h1"
          qr={<LiveQr tenantSlug={tenantSlug} token={token} initialPayload={issueCardQr(tenantId, card.cardId)} />}
          wallet={
            <>
              {(wallet.google || wallet.apple) && (
                <div className="wallet-buttons">
                  {googleUrl && <a href={googleUrl}>Agregar a Google Wallet</a>}
                  {wallet.apple && <a href={`/api/wallet/pass/apple/${tenantSlug}/${token}`}>Agregar a Apple Wallet</a>}
                </div>
              )}
              <p className="muted cust-note">Guarda este enlace: es tu tarjeta.</p>
            </>
          }
        />
      </main>
    </div>
  );
}
