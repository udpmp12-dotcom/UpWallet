import Link from "next/link";
import type { ReactNode } from "react";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { UserMenu } from "@/components/dashboard/user-menu";
import { UpWalletLogo } from "@/components/ui/upwallet-logo";
import { requireRole } from "@/lib/auth/permissions";
import { getStaffMember } from "@/modules/staff/service";
import { getTenant } from "@/modules/tenants/service";

// El layout no protege las paginas hijas (cada una vuelve a exigir el rol); solo pinta el menu del dueño.
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { tenantId, staffId } = await requireRole("owner");
  const [tenant, me] = await Promise.all([getTenant(tenantId), getStaffMember(tenantId, staffId)]);
  const name = me?.name ?? tenant?.name ?? "";

  return (
    <div className="dash">
      <header className="topbar">
        <div className="topbar-row">
          <Link href="/dashboard" className="brand" aria-label="UpWallet, ir al inicio">
            <UpWalletLogo height={28} />
          </Link>
          <DashboardNav />
          <div className="topbar-end">
            <UserMenu initial={name.charAt(0).toUpperCase()} name={name} business={tenant?.name ?? ""} />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
