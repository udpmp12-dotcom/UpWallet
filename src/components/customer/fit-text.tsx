"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ElementType } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Texto que baja de tamano hasta caber, sin salirse de su caja: `height` = que no pase del alto reservado (titular de
 * 2 lineas), `width` = que no pase de una linea (nombre). Los tamanos son pixeles del lienzo de 1024 de la tarjeta
 * (se convierten con --u), asi que cabe igual en cualquier ancho. Si ni al minimo cabe, la caja lo corta.
 */
export function FitText({
  as = "div",
  text,
  max,
  min,
  axis,
  initial,
  className,
}: {
  as?: "div" | "h2" | "p";
  text: string;
  max: number;
  min: number;
  axis: "height" | "width";
  initial?: number; // tamano de partida antes de medir (evita un salto visible al cargar)
  className?: string;
}) {
  const Tag = as as ElementType;
  const ref = useRef<HTMLElement>(null);
  const [size, setSize] = useState(initial ?? max);

  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    let s = max;
    const apply = () => (el.style.fontSize = `calc(var(--u) * ${s})`);
    const overflows = () => (axis === "height" ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1);
    apply();
    while (overflows() && s > min) {
      s -= 2;
      apply();
    }
    setSize(s);
  }, [max, min, axis]);

  useIsoLayoutEffect(fit, [fit, text]);
  // Al terminar de cargar la tipografia cambian los anchos: se mide de nuevo
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
    };
  }, [fit]);

  return (
    <Tag ref={ref} className={className} style={{ fontSize: `calc(var(--u) * ${size})` }}>
      {text}
    </Tag>
  );
}
