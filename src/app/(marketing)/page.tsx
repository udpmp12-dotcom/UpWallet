import Link from "next/link";
import { UpWalletLogo } from "@/components/ui/upwallet-logo";

export default function HomePage() {
  return (
    <div className="auth">
      <main className="home">
        <h1>
          <UpWalletLogo height={64} />
        </h1>
        <Link href="/login" className="btn-link">
          Iniciar sesión
        </Link>
      </main>
    </div>
  );
}
