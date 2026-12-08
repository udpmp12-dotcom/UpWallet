"use client";

const DAY_MS = 86_400_000;

/**
 * Fecha y hora en la zona del navegador de quien mira (los negocios aun no guardan zona horaria propia).
 * El servidor la pinta en su zona y el navegador la corrige, por eso el aviso de hidratacion va apagado.
 */
export function formatLocal(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / DAY_MS);
  const time = d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
  if (diff === 0) return `Hoy, ${time}`;
  if (diff === 1) return `Ayer, ${time}`;
  return `${d.toLocaleDateString("es-MX", { day: "numeric", month: "short" })}, ${time}`;
}

export function LocalTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {formatLocal(iso)}
    </time>
  );
}
