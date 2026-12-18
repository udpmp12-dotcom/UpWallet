import type { CSSProperties, ReactNode } from "react";
import { GIFT_PATH } from "@/lib/card-art";
import { CARD_TEXT, MAX_STAMPS, MIN_STAMPS, rowSizes, tileState } from "@/lib/card-layout";
import { stampOf } from "@/lib/stamps";
import { cardFont } from "./card-font";
import { FitText } from "./fit-text";

export type CardBrand = { color: string; textColor: string; logoSrc: string | null; logoScale?: number };

// Medidas en pixeles del lienzo de 1024 x 1536 (docs/CARD-TEMPLATE.md, seccion 3): el CSS las escala con --u.
const GRID_W = 896;
const GRID_GAP = 20;
const TILE_MAX = 168;

const rgba = (hex: string, a: number) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${a})`;
};

function Icon({ path, size, box = 100 }: { path: string; size: number; box?: number }) {
  return (
    <svg className="lc-ico" viewBox={`0 0 ${box} ${box}`} style={{ width: `calc(var(--u) * ${size})`, height: `calc(var(--u) * ${size})` }} aria-hidden="true">
      <path d={path} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/**
 * La tarjeta de lealtad, unica para todos los negocios: cambian el color y el logo. La usan la pagina
 * del cliente, la vista previa del dueno y la miniatura del Inicio, asi que lo que el dueno ve es lo que recibe su cliente.
 * Solo presentacion: el QR llega por `qr`. Tamanos en cqw: se ve igual a cualquier ancho.
 */
export function StampCard({
  brand,
  businessName,
  stamp,
  customerName,
  balance,
  required,
  qr,
  titleAs: Title = "p",
}: {
  brand: CardBrand;
  businessName: string;
  stamp?: string; // sello de las casillas llenas (lib/stamps.ts)
  customerName: string;
  balance: number;
  required: number;
  qr: ReactNode;
  titleAs?: "h1" | "h2" | "p";
}) {
  const visits = Math.max(0, Math.min(balance, required));
  const ready = balance >= required;
  const grid = required >= MIN_STAMPS && required <= MAX_STAMPS ? rowSizes(required) : null;
  const cols = grid ? Math.max(...grid) : 1;
  const tile = Math.min(TILE_MAX, Math.floor((GRID_W - (cols - 1) * GRID_GAP) / cols));

  const style = {
    "--brand": brand.color,
    "--fg": brand.textColor,
    "--stroke": rgba(brand.textColor, 0.6),
    "--halo": rgba(brand.textColor, 0.28),
    "--logo-scale": (brand.logoScale ?? 100) / 100,
  } as CSSProperties;

  const mark = stampOf(stamp);
  let index = 0;
  return (
    <div className={`lc-wrap ${cardFont.variable}`}>
      <article className="lc-card" style={style} aria-label={`Tarjeta de lealtad de ${businessName}`}>
        <Title className="lc-sr">{businessName}</Title>
        <header className="lc-top">
          <div className="lc-logo">
            {brand.logoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logoSrc} alt="" />
            ) : (
              <span className="lc-default-logo" aria-hidden="true" />
            )}
          </div>
        </header>

        <div className="lc-label-row">
          <span className="lc-label">{CARD_TEXT.visits}</span>
          <span className="lc-count">
            {visits} / {required}
          </span>
        </div>

        {grid ? (
          <div className="lc-grid" role="img" aria-label={`${visits} de ${required} visitas`}>
            {grid.map((k, r) => (
              <div className="lc-row" key={r}>
                {Array.from({ length: k }, () => {
                  const i = index++;
                  const state = tileState(i, required, visits);
                  return (
                    <span key={i} className={`lc-tile ${state}`} style={{ width: `calc(var(--u) * ${tile})`, height: `calc(var(--u) * ${tile})` }}>
                      {state === "lleno" && <Icon path={mark.path} size={Math.round(tile * mark.size)} />}
                      {(state === "premio-pendiente" || state === "premio-disponible") && <Icon path={GIFT_PATH} size={Math.round(tile * 0.6)} />}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          // Programas anteriores al limite de 12 visitas: no caben en cuadricula, se muestra una barra
          <div className="lc-grid" role="img" aria-label={`${visits} de ${required} visitas`}>
            <div className="lc-bar">
              <i style={{ width: `${(visits / required) * 100}%` }} />
            </div>
          </div>
        )}

        <div className="lc-divider" />

        <div className="lc-bottom">
          <div className="lc-left">
            <div>
              <div className="lc-client-label">{CARD_TEXT.client}</div>
              <FitText className="lc-client" text={customerName} max={112} min={48} axis="width" />
            </div>
            <div className={`lc-pill${ready ? " ready" : ""}`}>{ready ? CARD_TEXT.ready : CARD_TEXT.missing(required - visits)}</div>
          </div>
          <div className="lc-qr">{qr}</div>
        </div>

      </article>
    </div>
  );
}

/** La pagina del cliente: la tarjeta (con su QR dentro) y los botones de Wallet. */
export function CardView({ wallet, ...card }: React.ComponentProps<typeof StampCard> & { wallet?: ReactNode }) {
  return (
    <div className="card-view">
      <StampCard {...card} />
      <p className="muted cust-note">Toca el código para ampliarlo. Se renueva solo.</p>
      {wallet}
    </div>
  );
}
