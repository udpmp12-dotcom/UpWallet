import Link from "next/link";
import { Scanner } from "@/components/scanner/scanner";
import { Icon } from "@/components/ui/icon";
import { UpWalletLogo } from "@/components/ui/upwallet-logo";
import { requireRole } from "@/lib/auth/permissions";
import { logoutAction } from "@/modules/staff/actions";
import { getStaffMember } from "@/modules/staff/service";
import { getTenant } from "@/modules/tenants/service";

export default async function ScanPage() {
  // El owner tambien puede operar el scanner
  const { tenantId, staffId, role } = await requireRole("staff", "owner");
  const [tenant, me] = await Promise.all([getTenant(tenantId), getStaffMember(tenantId, staffId)]);

  return (
    <div className="scan">
      <header className="scan-bar">
        <UpWalletLogo height={24} />
        <span className="scan-actions">
          {role === "owner" && (
            <Link href="/dashboard" className="link">
              Panel
            </Link>
          )}
          <form action={logoutAction}>
            <button type="submit" className="secondary logout">
              <Icon name="logout" size={16} />
              Salir
            </button>
          </form>
        </span>
      </header>
      <main>
        <p className="eyebrow">
          {tenant?.name} · {me?.name}
        </p>
        <h1 className="scan-title">Scanner</h1>
        <Scanner />
      </main>
    </div>
  );
}
