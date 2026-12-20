import Link from "next/link";
import type { ReactNode } from "react";
import { LegalLinks } from "@/components/ui/legal-links";
import { UpWalletLogo } from "@/components/ui/upwallet-logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <main>
        <Link href="/" className="auth-brand" aria-label="UpWallet, ir al inicio">
          <UpWalletLogo height={44} />
        </Link>
        {children}
        <LegalLinks />
      </main>
    </div>
  );
}
