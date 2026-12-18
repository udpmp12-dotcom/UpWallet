import type { CSSProperties } from "react";
import { MAX_STAMPS, MIN_STAMPS } from "@/lib/card-layout";
import { STRIP_H, STRIP_W, stripSvg } from "@/lib/strip-svg";
import { SampleQr } from "./sample-qr";
import type { CardBrand } from "./stamp-card";

/**
 * Como se ve el pase en Apple Wallet (storeCard): logo y VISITAS arriba, el strip con las casillas, CLIENTE y PREMIO, y el QR.
 * Los textos son los de modules/wallet/apple.ts y el strip es el mismo dibujo que se manda en el .pkpass (lib/strip-svg.ts).
 * Medidas en puntos de un pase de 375 de ancho, escaladas con cqw: se ve igual a cualquier ancho.
 */
export function ApplePassPreview({
  brand,
  businessName,
  stamp,
  rewardName,
  customerName,
  balance,
  required,
}: {
  brand: CardBrand;
  businessName: string;
  stamp?: string;
  rewardName: string;
  customerName: string;
  balance: number;
  required: number;
}) {
  const ready = balance >= required;
  const hasStrip = required >= MIN_STAMPS && required <= MAX_STAMPS;
  const strip = hasStrip ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stripSvg(required, balance, brand.textColor, stamp))}` : null;

  // Wallet suaviza los pases claros con un degradado hacia gris abajo (en los oscuros no se nota)
  const light = brand.textColor.toLowerCase() !== "#ffffff";
  const style = {
    "--bg": brand.color,
    "--fg": brand.textColor,
    "--logo-scale": (brand.logoScale ?? 100) / 100,
    "--ap-sheen": light ? "linear-gradient(180deg, rgba(0,0,0,0) 22%, rgba(0,0,0,0.075) 100%)" : "none",
  } as CSSProperties;
  return (
    <div className="ap-wrap">
      <article className="ap-pass" style={style} aria-label={`Pase de Apple Wallet de ${businessName}`}>
        <header className="ap-head">
          {brand.logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="ap-logo" src={brand.logoSrc} alt={businessName} />
          ) : (
            // Sin logo propio: el logo por defecto (el pase real no lleva el nombre en texto)
            <span className="ap-logo ap-logo-default" role="img" aria-label={businessName} />
          )}
          <div className="ap-field right">
            <span className="ap-label">VISITAS</span>
            <span className="ap-value">
              {Math.min(balance, required)}/{required}
            </span>
          </div>
        </header>

        {strip && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="ap-strip" src={strip} width={STRIP_W} height={STRIP_H} alt={`${Math.min(balance, required)} de ${required} visitas`} />
        )}

        <div className="ap-fields">
          <div className="ap-field">
            <span className="ap-label">CLIENTE</span>
            <span className="ap-value">{customerName}</span>
          </div>
          <div className="ap-field">
            <span className="ap-label">{ready ? "¡PREMIO DISPONIBLE!" : "PREMIO"}</span>
            <span className="ap-value">{rewardName}</span>
          </div>
        </div>

        <div className="ap-code">
          <SampleQr />
          <span className="ap-code-alt">by UpWallet</span>
        </div>
      </article>
    </div>
  );
}
