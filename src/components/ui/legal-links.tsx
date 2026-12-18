import Link from "next/link";

/** Enlaces del pie: soporte, privacidad y terminos (Google Wallet y los usuarios los piden). */
export function LegalLinks() {
  return (
    <nav className="legal-links" aria-label="Información legal y soporte">
      <Link href="/soporte">Soporte</Link>
      <Link href="/privacidad">Privacidad</Link>
      <Link href="/terminos">Términos</Link>
    </nav>
  );
}
