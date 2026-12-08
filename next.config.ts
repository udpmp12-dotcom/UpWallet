import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // La camara solo se permite en este origen (scanner del empleado)
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Imagen minima para contenedores: solo lo que la app necesita para correr
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // Solo en desarrollo: abrir la app con 127.0.0.1 da una sesion aparte de la de localhost (sirve para probar con otra cuenta)
  allowedDevOrigins: ["127.0.0.1"],
  // Las pantallas "Programas" y "Marca" se unieron en "Tarjetas"
  async redirects() {
    return [
      { source: "/dashboard/programs", destination: "/dashboard/cards", permanent: false },
      { source: "/dashboard/programs/:id/edit", destination: "/dashboard/cards?p=:id", permanent: false },
      { source: "/dashboard/branding", destination: "/dashboard/cards", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
