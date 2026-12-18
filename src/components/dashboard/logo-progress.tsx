"use client";
import { useEffect, useState } from "react";

/** Mensajes por tiempo transcurrido (segundos): el modelo de imagen tarda 20 a 40 s, y el dueno debe ver que avanza. */
const STEPS: [number, string][] = [
  [0, "Leyendo tu logo…"],
  [8, "Redibujándolo en una sola fila…"],
  [22, "Ajustando el contraste con el color de tu tarjeta…"],
  [45, "Casi listo, últimos detalles…"],
  [75, "Está tardando más de lo normal. Puedes seguir esperando."],
];

/** Aviso de "esto tarda": ruedita, barra que avanza, paso actual y segundos. Solo se monta mientras se adecua el logo. */
export function LogoProgress() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const step = [...STEPS].reverse().find(([from]) => seconds >= from)![1];

  return (
    <div className="logo-progress">
      <div className="logo-progress-head">
        <span className="logo-spinner" aria-hidden="true" />
        {/* La region "status" se anuncia solo cuando cambia el paso, no cada segundo */}
        <span role="status" aria-live="polite" className="logo-progress-step">
          {step}
        </span>
        <span className="logo-progress-time" aria-hidden="true">
          {seconds} s
        </span>
      </div>
      <div className="logo-progress-bar" aria-hidden="true">
        <span />
      </div>
      <p className="hint-line">Esto tarda entre 20 y 40 segundos. No cierres esta página.</p>
    </div>
  );
}
