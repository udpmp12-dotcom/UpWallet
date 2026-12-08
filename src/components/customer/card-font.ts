import { Bricolage_Grotesque } from "next/font/google";

// Tipografia de la tarjeta (unica para todos los negocios). Next la descarga al compilar y la sirve desde nuestro dominio.
// El eje `opsz` (tamano optico) hace que a tamanos grandes use el trazo mas angosto: los titulares caben mejor.
export const cardFont = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], axes: ["opsz"], variable: "--font-card", display: "swap" });
