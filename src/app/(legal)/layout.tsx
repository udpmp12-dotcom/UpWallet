import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LegalLinks } from "@/components/ui/legal-links";
import { UpWalletLogo } from "@/components/ui/upwallet-logo";

export const metadata: Metadata = { robots: { index: true, follow: true } };

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-head">
        <Link href="/" aria-label="UpWallet, ir al inicio">
          <UpWalletLogo height={40} />
        </Link>
      </header>
      <main>{children}</main>
      <footer className="legal-foot">
        <LegalLinks />
      </footer>
    </div>
  );
}
