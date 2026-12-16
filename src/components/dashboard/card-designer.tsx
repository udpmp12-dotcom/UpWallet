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

// Colores de partida: el dueño casi nunca sabe qué hex quiere
const SWATCHES: { hex: string; name: string }[] = [
  { hex: "#1d1d1f", name: "Negro" },
  { hex: "#ffffff", name: "Blanco" },
  { hex: "#c8102e", name: "Rojo" },
  { hex: "#0071e3", name: "Azul" },
  { hex: "#0f7b4a", name: "Verde" },
  { hex: "#6d28d9", name: "Morado" },
  { hex: "#d6336c", name: "Rosa" },
];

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
  publicUrl,
}: {
  program: Program | null; // null = tarjeta nueva
  stampsLocked: boolean;
  businessName: string;
  initialColor: string;
  initialLogoScale: number;
  logoSrc: string | null;
  aiEnabled: boolean;
  publicUrl: string;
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
  const [copied, setCopied] = useState(false);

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

  async function copyLink() {
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const bump = (d: number) => setStamps(String(Math.min(MAX_STAMPS, Math.max(MIN_STAMPS, required + d))));

  return (
    <div className="cfg">
      {/* El producto es el protagonista: la tarjeta, grande y fija, cambia al instante con cada ajuste */}
      <section className="cfg-stage" aria-labelledby="h-vista">
        <h2 id="h-vista" className="sr-only">
          Así se ve tu tarjeta
        </h2>
        <div className="segmented" role="group" aria-label="Qué vista previa ver">
          <button type="button" aria-pressed={view === "apple"} onClick={() => setView("apple")}>
            Apple Wallet
          </button>
          <button type="button" aria-pressed={view === "web"} onClick={() => setView("web")}>
            Tarjeta web
          </button>
        </div>
        <div className="cust preview-frame stage-card">
          {view === "apple" ? (
            <ApplePassPreview brand={walletBrand} businessName={businessName} rewardName={reward || "Tu premio"} customerName="Ana" balance={sample} required={required} />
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
        <p className="stage-note">Con un cliente de ejemplo. El QR de muestra no sirve para sellar; el real es único para cada cliente.</p>
      </section>

      <form action={formAction} className="cfg-form">
        <section className="cfg-sec" aria-labelledby="h-id">
          <h2 id="h-id">Identidad de la tarjeta</h2>
          <label className="f">
            <span className="f-label">Nombre de la tarjeta</span>
            <input name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Tarjeta café" required maxLength={80} />
          </label>
          <div className="f">
            <span className="f-label" id="l-logo">
              Logo
            </span>
            <div className="logo-pick" role="group" aria-labelledby="l-logo">
              <span className="logo-thumb" style={{ background: color }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {walletBrand.logoSrc ? <img src={walletBrand.logoSrc} alt="Tu logo" /> : <small style={{ color: brand.textColor }}>Sin logo</small>}
              </span>
              <label className="pill-btn">
                <Icon name="upload" size={16} />
                {walletBrand.logoSrc ? "Cambiar logo" : "Subir logo"}
                <input
                  ref={fileInput}
                  name="logo"
                  type="file"
                  className="sr-only"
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
            </div>
            <span className="hint-line">PNG, JPG o WEBP. Se ve mejor horizontal y sin fondo.</span>
            {aiEnabled && (
              <button type="button" className="pill-btn ghost small" disabled={busy || !preview} onClick={() => prepare("ai")}>
                {busy ? "Adecuando…" : "Adecuar mi logo"}
              </button>
            )}
          </div>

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
              <p className="hint-line">{suggestion.note}</p>
              <div className="logo-compare-actions">
                <button type="button" className="primary" onClick={useSuggestion}>
                  Usar el adecuado
                </button>
                <button type="button" className="text-btn" onClick={() => setSuggestion(null)}>
                  Usar el mío
                </button>
              </div>
            </div>
          )}

          <label className="row">
            <span className="f-label">Tamaño del logo</span>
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
          </label>
        </section>

        <section className="cfg-sec" aria-labelledby="h-color">
          <h2 id="h-color">Colores</h2>
          <label className="row">
            <span className="f-label">Fondo del pase</span>
            <span className="color-pill">
              <input name="color" type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Elegir el color del fondo" />
              <code>{color.toUpperCase()}</code>
            </span>
          </label>
          <div className="swatches" role="group" aria-label="Colores sugeridos">
            {SWATCHES.map((c) => (
              <button key={c.hex} type="button" className="swatch" style={{ background: c.hex }} aria-label={c.name} title={c.name} aria-pressed={color.toLowerCase() === c.hex} onClick={() => setColor(c.hex)} />
            ))}
          </div>
          <div className="row">
            <span className="f-label">Texto y etiquetas</span>
            <span className="color-pill static">
              <i style={{ background: brand.textColor }} aria-hidden="true" />
              <code>Automático</code>
            </span>
          </div>
          <span className="hint-line">El texto pasa a blanco o negro solo, para que siempre se lea.</span>
        </section>

        <section className="cfg-sec" aria-labelledby="h-premio">
          <h2 id="h-premio">Premio y visitas</h2>
          <label className="f">
            <span className="f-label">Premio</span>
            <input name="rewardName" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="Ej. Café gratis" required maxLength={80} />
          </label>
          {stampsLocked ? (
            <p className="note-box">
              Visitas para el premio: <strong>{program?.stampsRequired}</strong>. Ya hay sellos registrados, así que no se puede cambiar. Para otro número, archiva esta tarjeta y crea una nueva.
            </p>
          ) : (
            <div className="f">
              <span className="f-label" id="l-visitas">
                Visitas para el premio
              </span>
              <div className="stepper" role="group" aria-labelledby="l-visitas">
                <button type="button" aria-label="Una visita menos" disabled={required <= MIN_STAMPS} onClick={() => bump(-1)}>
                  −
                </button>
                <input name="stampsRequired" type="number" inputMode="numeric" min={MIN_STAMPS} max={MAX_STAMPS} value={stamps} onChange={(e) => setStamps(e.target.value)} required aria-label="Visitas para el premio" />
                <button type="button" aria-label="Una visita más" disabled={required >= MAX_STAMPS} onClick={() => bump(1)}>
                  +
                </button>
              </div>
              <span className="hint-line">Entre {MIN_STAMPS} y {MAX_STAMPS}. La última casilla es el premio.</span>
            </div>
          )}
          <div className="f">
            <label className="f-label" htmlFor="f-cooldown">
              Minutos entre visitas del mismo cliente
            </label>
            <input id="f-cooldown" name="cooldownMinutes" type="number" min={0} max={1440} value={cooldown} onChange={(e) => setCooldown(e.target.value)} required />
            <span className="hint-line">Evita que un cliente se selle dos veces seguidas. 0 = sin límite.</span>
          </div>
        </section>

        <section className="cfg-sec" aria-labelledby="h-textos">
          <h2 id="h-textos">Textos de la tarjeta web</h2>
          <label className="f">
            <span className="f-label">Titular</span>
            <input name="headline" value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Ej. Su próximo café, gratis." maxLength={HEADLINE_MAX} />
            <span className="hint-line">
              {headline.length}/{HEADLINE_MAX} · hasta 2 líneas
            </span>
          </label>
          <label className="f">
            <span className="f-label">Pie</span>
            <input name="footer" value={footer} onChange={(e) => setFooter(e.target.value)} placeholder="Ej. {n} visitas · 1 café gratis" maxLength={FOOTER_MAX} />
            <span className="hint-line">
              {footer.length}/{FOOTER_MAX} · 1 línea. <code>{"{n}"}</code> se cambia por el número de visitas. Vacíos = textos por defecto. Solo salen en la tarjeta web.
            </span>
          </label>
        </section>

        <section className="cfg-sec" aria-labelledby="h-share">
          <h2 id="h-share">Compartir</h2>
          <span className="hint-line first">Ponlo en tu mostrador o mándalo por WhatsApp. Ahí tus clientes se registran y guardan su tarjeta.</span>
          <div className="link-row">
            <code>{publicUrl}</code>
            <button type="button" className="pill-btn small" onClick={copyLink}>
              <Icon name={copied ? "check" : "copy"} size={14} />
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
        </section>

        <div className="save-bar">
          <div className="save-msg" aria-live="polite">
            {state.error && <p role="alert">{state.error}</p>}
            {state.saved && (
              <p role="status" className="saved">
                <Icon name="check" size={16} />
                <span>Guardado. Tus clientes ya ven los cambios.</span>
              </p>
            )}
            {!state.error && !state.saved && <p className="idle">Los pases ya guardados se actualizan solos.</p>}
          </div>
          <button type="submit" className="primary" disabled={pending}>
            {pending ? "Guardando…" : program ? "Guardar cambios" : "Crear tarjeta"}
          </button>
        </div>
      </form>
    </div>
  );
}
