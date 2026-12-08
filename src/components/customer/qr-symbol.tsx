import type { QrMatrix } from "@/lib/qr-matrix";

/** El QR como SVG (modulos nitidos). El color lo pone la tarjeta con --qr-ink. */
export function QrSymbol({ matrix, className, payload }: { matrix: QrMatrix; className?: string; payload?: string }) {
  return (
    <svg
      viewBox={`0 0 ${matrix.size} ${matrix.size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Código QR de tu tarjeta"
      className={className}
      data-qr-payload={payload}
    >
      <path d={matrix.path} fill="var(--qr-ink, #1b0a14)" />
    </svg>
  );
}
