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

type Step = "design" | "prize" | "publish";
const STEPS: { id: Step; label: string }[] = [
  { id: "design", label: "Diseño" },
  { id: "prize", label: "Premio" },
  { id: "publish", label: "Publicar" },
];
// Colores de partida: el dueño casi nunca sabe qué hex quiere
const SWATCHES = ["#000000", "#ffffff", "#c8102e", "#0a3cff", "#0f7b4a", "#e8710a", "#6d28d9"];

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
  const [step, setStep] = useState<Step>("design");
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

  /** Si el navegador rechaza un campo (p. ej. el premio vacío) hay que llevar al dueño al paso donde está. */
  function onInvalid(e: React.FormEvent<HTMLFormElement>) {
    const el = e.target as HTMLElement;
    const pane = el.closest<HTMLElement>("[data-step]");
    if (pane) setStep(pane.dataset.step as Step);
    el.closest("details")?.setAttribute("open", "");
  }

  async function copyLink() {
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const last = STEPS[STEPS.length - 1]!.id;
  const next = STEPS[STEPS.findIndex((x) => x.id === step) + 1]?.id;

  return (
    <div className="cards-grid">
      <form action={formAction} className="cards-form editor" onInvalidCapture={onInvalid}>
        <nav className="steps" role="tablist" aria-label="Pasos para diseñar tu tarjeta">
          {STEPS.map((x, i) => (
            <button key={x.id} type="button" role="tab" id={`tab-${x.id}`} aria-selected={step === x.id} aria-controls={`pane-${x.id}`} onClick={() => setStep(x.id)}>
              <span className="steps-n">{i + 1}</span>
              {x.label}
            </button>
          ))}
        </nav>

        {/* PASO 1: cómo se ve */}
        <section className="step-pane" id="pane-design" role="tabpanel" aria-labelledby="tab-design" data-step="design" hidden={step !== "design"}>
          <h2>Tu logo</h2>
          <div className="logo-row">
            <span className="logo-thumb" style={{ background: color }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {walletBrand.logoSrc ? <img src={walletBrand.logoSrc} alt="Tu logo" /> : <small style={{ color: brand.textColor }}>Sin logo</small>}
            </span>
            <div className="logo-pick">
              <input
                ref={fileInput}
                name="logo"
                type="file"
                aria-label="Elegir logo (PNG, JPG o WebP)"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setPreview(f ? URL.createObjectURL(f) : null);
                  setWalletPreview(null);
                  setSuggestion(null);
                  if (f) prepare("tidy");
                }}
              />
              <p className="muted hint">Mejor horizontal y con fondo transparente. PNG, JPG o WebP, hasta 512 KB.</p>
            </div>
          </div>

          {aiEnabled && (
            <div className="logo-adapt">
              <button type="button" className="btn-link" disabled={busy || !preview} onClick={() => prepare("ai")}>
                {busy ? "Adecuando…" : "Adecuar mi logo"}
              </button>
              <span className="muted hint">
                {preview ? "Lo acomodamos en una sola fila, con las mismas piezas de tu logo." : "Primero elige tu logo."}
              </span>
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

          <details className="opt">
            <summary>Consejos para que se vea bien</summary>
            <ul>
              <li>
                <strong>Horizontal</strong>: en Wallet cabe en una franja de 3 de ancho por 1 de alto.
              </li>
              <li>
                <strong>Sin fondo</strong>: si es blanco liso, lo quitamos solos.
              </li>
              <li>
                <strong>Sin frases chicas</strong>: a ese tamaño no se leen.
              </li>
              <li>
                <strong>Que contraste</strong> con el color de tu tarjeta.
              </li>
            </ul>
          </details>

          <h2>Color de tu marca</h2>
          <div className="swatches" role="group" aria-label="Colores sugeridos">
            {SWATCHES.map((c) => (
              <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Color ${c}`} aria-pressed={color.toLowerCase() === c} onClick={() => setColor(c)} />
            ))}
            <label className="swatch-custom">
              <input name="color" type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Elegir otro color" />
              <code>{color.toUpperCase()}</code>
            </label>
          </div>
          <p className="muted hint">El texto de la tarjeta cambia solo a blanco o negro para que se lea.</p>

          <details className="opt">
            <summary>Tamaño del logo</summary>
            <label className="field">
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
              <span className="muted counter">100 % es el máximo que cabe. Google Wallet recorta el logo en círculo y no cambia con esto.</span>
            </label>
          </details>
        </section>

        {/* PASO 2: qué gana el cliente */}
        <section className="step-pane" id="pane-prize" role="tabpanel" aria-labelledby="tab-prize" data-step="prize" hidden={step !== "prize"}>
          <h2>Tu premio</h2>
          <p className="muted">El cliente junta sellos (visitas) y canjea un premio.</p>
          <label className="field">
            Nombre de la tarjeta
            <input name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Tarjeta café" required maxLength={80} />
          </label>
          <label className="field">
            Premio
            <input name="rewardName" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="Ej. Café gratis" required maxLength={80} />
          </label>
          {stampsLocked ? (
            <p className="field note">
              Sellos para el premio: <strong>{program?.stampsRequired}</strong>. Ya hay sellos registrados, así que no se puede cambiar. Para otro número, archiva esta tarjeta y crea una nueva.
            </p>
          ) : (
            <label className="field">
              Sellos para el premio
              <input name="stampsRequired" type="number" min={MIN_STAMPS} max={MAX_STAMPS} value={stamps} onChange={(e) => setStamps(e.target.value)} required />
              <span className="muted counter">Entre {MIN_STAMPS} y {MAX_STAMPS}. El último es el premio.</span>
            </label>
          )}
          <details className="opt">
            <summary>Ajustes avanzados</summary>
            <label className="field">
              Minutos entre sellos del mismo cliente
              <input name="cooldownMinutes" type="number" min={0} max={1440} value={cooldown} onChange={(e) => setCooldown(e.target.value)} required />
              <span className="muted counter">Evita que un cliente se selle dos veces seguidas. 0 = sin límite.</span>
            </label>
          </details>
        </section>

        {/* PASO 3: compartirla */}
        <section className="step-pane" id="pane-publish" role="tabpanel" aria-labelledby="tab-publish" data-step="publish" hidden={step !== "publish"}>
          <h2>Compártela con tus clientes</h2>
          <p className="muted">Ponlo en tu mostrador o mándalo por WhatsApp. Ahí se registran y guardan su tarjeta.</p>
          <div className="link-row">
            <code>{publicUrl}</code>
            <button type="button" className="secondary" onClick={copyLink}>
              {copied ? "¡Copiado!" : "Copiar"}
            </button>
          </div>

          <details className="opt">
            <summary>Textos de la tarjeta web (opcional)</summary>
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
            <p className="muted hint">Si los dejas vacíos usamos unos por defecto. Solo salen en la tarjeta web, no en Apple Wallet.</p>
          </details>
          <p className="muted hint">Los pases que tus clientes ya guardaron se actualizan solos en su siguiente sello o canje.</p>
        </section>

        <div className="save-bar">
          <div className="save-msg" aria-live="polite">
            {state.error && <p role="alert">{state.error}</p>}
            {state.saved && (
              <p role="status" className="saved">
                <Icon name="check" size={18} />
                <span>
                  <strong>Guardado.</strong> Tus clientes ya ven los cambios.
                </span>
              </p>
            )}
          </div>
          {step !== last && next && (
            <button type="button" className="secondary" onClick={() => setStep(next)}>
              Siguiente
            </button>
          )}
          <button type="submit" className="primary" disabled={pending}>
            {pending ? "Guardando…" : program ? "Guardar cambios" : "Crear tarjeta"}
          </button>
        </div>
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
        <p className="muted hint">Vista previa con un cliente de ejemplo. El QR de ejemplo no sirve para sellar; el real es único para cada cliente.</p>
      </section>
    </div>
  );
}
