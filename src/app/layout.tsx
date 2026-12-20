import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./apple.css";

export const metadata: Metadata = {
  title: "UpWallet",
  description: "Tarjetas de lealtad para cualquier negocio",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // el contenido llega al borde en iPhone con notch; los margenes usan env(safe-area-inset-*)
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
