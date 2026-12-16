import { Plus_Jakarta_Sans } from "next/font/google";

// Tipografia de la tarjeta (unica para todos los negocios): geometrica y moderna, con trazos firmes. Next la descarga al
// compilar y la sirve desde nuestro dominio. Es una fuente variable: sirve cualquier peso de 200 a 800.
export const cardFont = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-card", display: "swap" });
