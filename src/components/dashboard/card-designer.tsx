"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ApplePassPreview } from "@/components/customer/apple-pass-preview";
import { SampleQr } from "@/components/customer/sample-qr";
import { CardView } from "@/components/customer/stamp-card";
import { Icon } from "@/components/ui/icon";
import { MAX_STAMPS, MIN_STAMPS } from "@/lib/card-layout";
import { createCardAction, updateCardAction, type CardState } from "@/modules/programs/card-actions";
import { footerOf, headlineOf } from "@/modules/programs/copy";
import { FOOTER_MAX, HEADLINE_MAX } from "@/modules/programs/validators";
import { prepareLogoAction, type PrepareLogoState } from "@/modules/tenants/branding-actions";
import { LOGO_SCALE_MAX, LOGO_SCALE_MIN, textColorFor } from "@/modules/tenants/brand";

type Program = { id: string; name: string; rewardName: string; stampsRequired: number; cooldownMinutes: number; headline?: string; footer?: string };

/** Editor de la tarjeta con vista previa en vivo: lo que se escribe, el color y el logo se ven al instante en la tarjeta. */
export function CardDesigner({
  program,
  stampsLocked,
  businessName,
  initialColor,
  initialLogoScale,
  logoSrc,
  aiEnabled,
}: {
  program: Program | null; // null = tarjeta nueva
  stampsLocked: boolean;
  businessName: string;
  initialColor: string;
  initialLogoScale: number;
  logoSrc: string | null;
  aiEnabled: boolean;
}) {
  const action = program ? updateCardAction.bind(null, program.id) : createCardAction;
  const [state, formAction, pending] = useActionState<CardState, FormData>(action, {});

  const [name, setName] = useState(program?.name ?? "");
  const [reward, setReward] = useState(program?.rewardName ?? "");
  const [stamps, setStamps] = useState(String(program?.stampsRequired ?? 8));
  const [cooldown, setCooldown] = useState(String(program?.cooldownMinutes ?? 5));
  const [headline, setHeadline] = useState(program?.headline ?? "");
  const [footer, setFooter] = useState(program?.footer ?? "");
  const [color, setColor] = useState(initialColor);
  const [logoScale, setLogoScale] = useState(initialLogoScale);
  const [preview, setPreview] = useState<string | null>(null); // logo elegido, tal cual (tarjeta web)
  const [walletPreview, setWalletPreview] = useState<string | null>(null); // el mismo logo ya limpiado como lo recibe Apple Wallet
  const [suggestion, setSuggestion] = useState<PrepareLogoState | null>(null); // propuesta de la IA, pendiente de que el dueno elija
  const [busy, startBusy] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<"apple" | "web">("apple");

  // Al cambiar de tarjeta o guardar, el logo nuevo ya viene del servidor
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  // 50 = tope de lo guardado en programas anteriores al limite de 12 (esos se ven con barra de progreso)
  const required = Math.min(50, Math.max(MIN_STAMPS, Math.floor(Number(stamps)) || 8));
  const sample = Math.max(1, Math.round(required * 0.4));
  const brand = { color, textColor: textColorFor(color), logoSrc: preview ?? logoSrc, logoScale };
  // Apple Wallet limpia el logo antes de ponerlo en el pase: la vista previa tambien, para que se vea igual
  const walletBrand = { ...brand, logoSrc: walletPreview ?? (preview ? preview : logoSrc ? `${logoSrc}&wallet=1` : null) };

  /** Manda el logo elegido al servidor: "tidy" (gratis) para la vista previa de Apple, "ai" para la propuesta de la IA. */
  function prepare(mode: "tidy" | "ai") {
    const f = fileInput.current?.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.set("logo", f);
    fd.set("mode", mode);
    startBusy(async () => {
      const r = await prepareLogoAction(fd);
      if (mode === "ai") setSuggestion(r);
      else if (r.png) setWalletPreview(r.png);
    });
  }

  /** "Usar el adecuado": el archivo del formulario pasa a ser el que propuso la IA, y asi se guarda. */
  async function useSuggestion() {
    if (!suggestion?.png || !fileInput.current) return;
    const blob = await (await fetch(suggestion.png)).blob();
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "logo-adecuado.png", { type: "image/png" }));
    fileInput.current.files = dt.files;
    setPreview(suggestion.png);
    setWalletPreview(suggestion.png);
    setSuggestion(null);
  }

  return (
    <div className="cards-grid">
      <form action={formAction} className="cards-form">
        <section className="panel form-panel" aria-labelledby="h-programa">
          <h2 id="h-programa">Programa</h2>
          <p className="muted">
            Tipo de tarjeta: <strong>Sellos</strong>. El cliente junta sellos y canjea un premio.
          </p>
          <label className="field">
            Nombre de la tarjeta
            <input name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Tarjeta café" required maxLength={80} />
          </label>
          <label className="field">
            Premio
            <input name="rewardName" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="Ej. Café gratis" required maxLength={80} />
          </label>
          <div className="field-grid">
            {stampsLocked ? (
              <p className="field note">
                Sellos para el premio: <strong>{program?.stampsRequired}</strong>. Ya hay sellos registrados, así que este número no se puede cambiar. Para otro número, archiva esta tarjeta y crea una nueva.
              </p>
            ) : (
              <label className="field">
                Sellos para el premio
                <input name="stampsRequired" type="number" min={MIN_STAMPS} max={MAX_STAMPS} value={stamps} onChange={(e) => setStamps(e.target.value)} required />
              </label>
            )}
            <label className="field">
              Minutos entre sellos del mismo cliente
              <input name="cooldownMinutes" type="number" min={0} max={1440} value={cooldown} onChange={(e) => setCooldown(e.target.value)} required />
            </label>
          </div>
        </section>

        <section className="panel form-panel" aria-labelledby="h-textos">
          <h2 id="h-textos">Textos de la tarjeta</h2>
          <p className="muted">Si los dejas vacíos se usan unos por defecto. Mira cómo quedan en la vista previa.</p>
          <label className="field">
            Titular
            <input name="headline" value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Ej. Su próximo café, gratis." maxLength={HEADLINE_MAX} />
            <span className="muted counter">
              {headline.length}/{HEADLINE_MAX} · hasta 2 líneas
            </span>
          </label>
          <label className="field">
            Pie
            <input name="footer" value={footer} onChange={(e) => setFooter(e.target.value)} placeholder="Ej. {n} visitas · 1 café gratis" maxLength={FOOTER_MAX} />
            <span className="muted counter">
              {footer.length}/{FOOTER_MAX} · 1 línea. <code>{"{n}"}</code> se cambia por el número de visitas
            </span>
          </label>
        </section>

        <section className="panel form-panel" aria-labelledby="h-marca">
          <h2 id="h-marca">Logo y color</h2>
          <p className="muted">Se usan en todas tus tarjetas y en los pases de Apple y Google Wallet.</p>
          <div className="note logo-reqs">
            <strong>Qué logo conviene</strong>
            <ul>
              <li>
                <strong>Horizontal</strong>: el espacio en Wallet es una franja de 160 × 50 pt (3 de ancho por 1 de alto). Un logo cuadrado o apilado se ve chico.
              </li>
              <li>
                <strong>Fondo transparente</strong> (PNG). Si tiene fondo blanco liso lo quitamos solos.
              </li>
              <li>
                <strong>Sin frases pequeñas</strong> (eslogan, dirección): a ese tamaño no se leen.
              </li>
              <li>
                <strong>Que contraste</strong> con el color de tu tarjeta. Mínimo 48 px por lado, hasta 512 KB.
              </li>
            </ul>
          </div>
          <label className="field">
            Tu logo (PNG, JPG o WebP)
            <input
              ref={fileInput}
              name="logo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setPreview(f ? URL.createObjectURL(f) : null);
                setWalletPreview(null);
                setSuggestion(null);
                if (f) prepare("tidy");
              }}
            />
          </label>
          {aiEnabled && (
            <div className="logo-adapt">
              <p className="muted">¿Tu logo es cuadrado, apilado o trae frases? Deja que lo adecuemos: lo acomoda en una fila horizontal con las mismas piezas de tu logo.</p>
              <button type="button" className="btn-link" disabled={busy || !preview} onClick={() => prepare("ai")}>
                {busy ? "Adecuando…" : "Adecuar mi logo"}
              </button>
              {!preview && <span className="muted counter">Primero elige tu logo arriba.</span>}
              {suggestion?.error && <p role="alert">{suggestion.error}</p>}
              {suggestion?.png && (
                <div className="logo-compare" role="group" aria-label="Tu logo y la versión adecuada">
                  <figure style={{ background: color }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={preview ?? ""} alt="Tu logo" />
                    <figcaption style={{ color: brand.textColor }}>Tu logo</figcaption>
                  </figure>
                  <figure style={{ background: color }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={suggestion.png} alt="Versión adecuada" />
                    <figcaption style={{ color: brand.textColor }}>Adecuado</figcaption>
                  </figure>
                  <p className="muted">{suggestion.note}</p>
                  <div className="logo-compare-actions">
                    <button type="button" className="primary" onClick={useSuggestion}>
                      Usar el adecuado
                    </button>
                    <button type="button" className="btn-link" onClick={() => setSuggestion(null)}>
                      Usar el mío
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <label className="field">
            Tamaño del logo
            <span className="range-row">
              <input
                name="logoScale"
                type="range"
                min={LOGO_SCALE_MIN}
                max={LOGO_SCALE_MAX}
                step={5}
                value={logoScale}
                onChange={(e) => setLogoScale(Number(e.target.value))}
                aria-valuetext={`${logoScale} %`}
              />
              <output>{logoScale} %</output>
            </span>
            <span className="muted counter">100 % es el máximo que cabe en la tarjeta y en Apple Wallet. Google Wallet recorta el logo en círculo y no cambia con esto.</span>
          </label>
          <label className="field">
            Color de tu marca
            <span className="color-row">
              <input name="color" type="color" value={color} onChange={(e) => setColor(e.target.value)} />
              <code>{color.toUpperCase()}</code>
            </span>
          </label>
        </section>

        {state.error && <p role="alert">{state.error}</p>}
        {state.saved && (
          <p role="status" className="notice">
            <Icon name="check" size={18} />
            <span>
              <strong>Guardado.</strong> Tus clientes ya ven los cambios.
            </span>
          </p>
        )}
        <button type="submit" className="primary wide" disabled={pending}>
          {pending ? "Guardando…" : program ? "Guardar cambios" : "Crear tarjeta"}
        </button>
      </form>

      <section className="panel cards-preview" aria-labelledby="h-vista">
        <h2 id="h-vista">Así se ve tu tarjeta</h2>
        <div className="preview-switch" role="group" aria-label="Qué vista previa ver">
          <button type="button" aria-pressed={view === "apple"} onClick={() => setView("apple")}>
            Apple Wallet
          </button>
          <button type="button" aria-pressed={view === "web"} onClick={() => setView("web")}>
            Tarjeta web
          </button>
        </div>
        <div className="cust preview-frame">
          {view === "apple" ? (
            <ApplePassPreview
              brand={walletBrand}
              businessName={businessName}
              rewardName={reward || "Tu premio"}
              customerName="Ana"
              balance={sample}
              required={required}
            />
          ) : (
            <CardView
              brand={brand}
              businessName={businessName}
              headline={headlineOf({ headline })}
              footer={footerOf({ footer, stampsRequired: required, rewardName: reward || "Tu premio" })}
              customerName="Ana"
              balance={sample}
              required={required}
              qr={<SampleQr />}
              wallet={
                <div className="wallet-buttons" aria-hidden="true">
                  <span>Agregar a Google Wallet</span>
                  <span>Agregar a Apple Wallet</span>
                </div>
              }
            />
          )}
        </div>
        <p className="muted hint">
          {view === "apple" ? "Así se ve el pase en Apple Wallet; el titular y el pie solo salen en la tarjeta web. " : ""}
          Vista previa con un cliente de ejemplo. El QR de ejemplo no sirve para sellar; el real es único para cada cliente.
        </p>
      </section>
    </div>
  );
}
