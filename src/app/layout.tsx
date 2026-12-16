import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./apple.css";

export const metadata: Metadata = {
  title: "UpWallet",
  description: "Tarjetas de lealtad para cualquier negocio",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
