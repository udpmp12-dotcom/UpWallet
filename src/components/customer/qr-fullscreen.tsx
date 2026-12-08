"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CARD_TEXT, qrModulePx } from "@/lib/card-layout";
import type { QrMatrix } from "@/lib/qr-matrix";

/** QR a pantalla completa para que el escaner lo lea con facilidad: fondo claro, modulos de tamano entero, un toque lo cierra. */
export function QrFullscreen({ matrix, onClose }: { matrix: QrMatrix; onClose: () => void }) {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const measure = () => setWidth(window.innerWidth);
    measure();
    window.addEventListener("resize", measure);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("resize", measure);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  // El ancho de la pantalla se conoce solo en el navegador; el portal tambien
  if (typeof document === "undefined") return null;
  const px = width ? qrModulePx(Math.min(width, 430), matrix.size) * matrix.size : 0;

  return createPortal(
    <div className="lc-full" role="dialog" aria-modal="true" aria-label="Código QR ampliado" onClick={onClose}>
      <p className="lc-full-hint">{CARD_TEXT.qrHint}</p>
      {px > 0 && (
        <svg width={px} height={px} viewBox={`0 0 ${matrix.size} ${matrix.size}`} shapeRendering="crispEdges" aria-hidden="true">
          <path d={matrix.path} fill="#1b0a14" />
        </svg>
      )}
      <p className="lc-full-close">Toca para cerrar</p>
    </div>,
    document.body,
  );
}
