"use client";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ApplePassPreview } from "@/components/customer/apple-pass-preview";
import { SampleQr } from "@/components/customer/sample-qr";
import { CardView } from "@/components/customer/stamp-card";
import { LogoProgress } from "@/components/dashboard/logo-progress";
import { Icon } from "@/components/ui/icon";
import { MAX_STAMPS, MIN_STAMPS } from "@/lib/card-layout";
import type { QrMatrix } from "@/lib/qr-matrix";
import { DEFAULT_STAMP, STAMP_LIST, stampOf } from "@/lib/stamps";
import { createCardAction, updateCardAction, type CardState } from "@/modules/programs/card-actions";
import { prepareLogoAction, type PrepareLogoState } from "@/modules/tenants/branding-actions";
import { LOGO_SCALE_MAX, LOGO_SCALE_MIN, textColorFor } from "@/modules/tenants/brand";

// Colores de partida: el dueño casi nunca sabe qué hex quiere. Del más neutro al más vivo; "Otro" abre el selector completo.
const PALETTE: { hex: string; name: string }[] = [
  { hex: "#000000", name: "Negro" },
  { hex: "#1d1d1f", name: "Grafito" },
  { hex: "#14213d", name: "Marino" },
  { hex: "#0071e3", name: "Azul" },
  { hex: "#0ea5e9", name: "Celeste" },
  { hex: "#0f7b4a", name: "Verde" },
  { hex: "#14b8a6", name: "Turquesa" },
  { hex: "#6d28d9", name: "Morado" },
  { hex: "#7b1e3a", name: "Vino" },
  { hex: "#c8102e", name: "Rojo" },
  { hex: "#ea580c", name: "Naranja" },
  { hex: "#f5b301", name: "Mostaza" },
  { hex: "#6f4e37", name: "Café" },
  { hex: "#d6336c", name: "Rosa" },
  { hex: "#ffffff", name: "Blanco" },
];
const HEX = /^#[0-9a-f]{6}$/;

/** Menú plegable del panel: solo uno abierto a la vez (mismo `name`), con un resumen de lo elegido a la derecha. */
function Panel({ title, summary, open, children }: { title: string; summary: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="cfg-acc" name="cfg-panel" open={open || undefined}>
      <summary>
        <span className="acc-title">{title}</span>
        <span className="acc-sum">{summary}</span>
        <Icon name="chevron-down" size={16} />
      </summary>
      <div className="acc-body">{children}</div>
    </details>
  );
}

const QUIET = 4; // zona de silencio del QR, en modulos (lo que pide el estandar)

/** El QR de compartir como SVG suelto: negro sobre blanco y con su zona de silencio, para imprimirlo o mandarlo. */
function qrSvg(m: QrMatrix, px?: number): string {
  const s = m.size + QUIET * 2;
  const dim = px ? ` width="${px}" height="${px}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}"${dim} shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="#fff"/><path transform="translate(${QUIET} ${QUIET})" d="${m.path}" fill="#000"/></svg>`;
}

function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

type Program = { id: string; name: string; rewardName: string; stampsRequired: number; cooldownMinutes: number; stamp?: string };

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
  shareQr,
}: {
  program: Program | null; // null = tarjeta nueva
  stampsLocked: boolean;
  businessName: string;
  initialColor: string;
  initialLogoScale: number;
  logoSrc: string | null;
  aiEnabled: boolean;
  publicUrl: string;
  shareQr: QrMatrix; // el QR del enlace de compartir (se calcula en el servidor)
}) {
  const action = program ? updateCardAction.bind(null, program.id) : createCardAction;
  const [state, formAction, pending] = useActionState<CardState, FormData>(action, {});

  const [name, setName] = useState(program?.name ?? "");
  const [reward, setReward] = useState(program?.rewardName ?? "");
  const [stamps, setStamps] = useState(String(program?.stampsRequired ?? 8));
  const [cooldown, setCooldown] = useState(String(program?.cooldownMinutes ?? 5));
  const [stamp, setStamp] = useState<string>(stampOf(program?.stamp ?? DEFAULT_STAMP).id);
  const [color, setColor] = useState(initialColor);
  const [logoScale, setLogoScale] = useState(initialLogoScale);
  const [preview, setPreview] = useState<string | null>(null); // logo elegido, tal cual (tarjeta web)
  const [walletPreview, setWalletPreview] = useState<string | null>(null); // el mismo logo ya limpiado como lo recibe Apple Wallet
  const [suggestion, setSuggestion] = useState<PrepareLogoState | null>(null); // propuesta de la IA, pendiente de que el dueno elija
  const [busy, startBusy] = useTransition();
  const [aiBusy, setAiBusy] = useState(false); // "Adecuar" en curso (tarda 20 a 40 s): muestra el indicador de progreso
  const fileInput = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<"apple" | "web">("apple");
  const [copied, setCopied] = useState(false);
  const [shareView, setShareView] = useState<"link" | "qr">("link");
  const [hexDraft, setHexDraft] = useState<string | null>(null); // lo que se va escribiendo en el campo del color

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
    fd.set("color", color); // n8n ajusta el contraste del logo al color de la tarjeta
    if (mode === "ai") {
      setSuggestion(null); // que no se quede la propuesta anterior mientras se prepara la nueva
      setAiBusy(true);
    }
    startBusy(async () => {
      try {
        const r = await prepareLogoAction(fd);
        if (mode === "ai") setSuggestion(r);
        else if (r.png) setWalletPreview(r.png);
      } catch {
        if (mode === "ai") setSuggestion({ error: "No pudimos adecuar el logo. Revisa tu conexión e inténtalo de nuevo" });
      } finally {
        if (mode === "ai") setAiBusy(false);
      }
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

  const qrFile = `qr-${publicUrl.split("/").pop() || "tarjeta"}`;
  function downloadQrSvg() {
    saveBlob(new Blob([qrSvg(shareQr)], { type: "image/svg+xml" }), `${qrFile}.svg`);
  }
  /** PNG grande (~1024 px) con modulos de tamano entero, para que quede nitido al imprimir. */
  async function downloadQrPng() {
    const total = shareQr.size + QUIET * 2;
    const px = Math.ceil(1024 / total) * total;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(shareQr, px))}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = px;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, px, px);
    canvas.toBlob((b) => b && saveBlob(b, `${qrFile}.png`), "image/png");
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
            <ApplePassPreview brand={walletBrand} businessName={businessName} stamp={stamp} rewardName={reward || "Tu premio"} customerName="Ana" balance={sample} required={required} />
          ) : (
            <CardView
              brand={brand}
              businessName={businessName}
              stamp={stamp}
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

      <form
        action={formAction}
        className="cfg-form"
        // Un campo vacio dentro de un menu cerrado no se puede enfocar y bloquearia el envio sin avisar: se abre el menu del
        // primer campo con error (solo el primero: como solo hay un menu abierto a la vez, abrir otro cerraria ese)
        onInvalidCapture={(e) => {
          const el = e.target as HTMLElement;
          if (el === e.currentTarget.querySelector(":invalid")) el.closest("details")?.setAttribute("open", "");
        }}
      >
        <Panel title="Identidad" summary={`${name.trim() || "Sin nombre"}${walletBrand.logoSrc ? "" : " · falta el logo"}`} open>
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
                {walletBrand.logoSrc ? <img src={walletBrand.logoSrc} alt="Tu logo" /> : <small className="need" style={{ color: brand.textColor }}>Obligatorio</small>}
              </span>
              <div className="logo-btns">
                <label className="pill-btn">
                  <Icon name="upload" size={16} />
                  {walletBrand.logoSrc ? "Cambiar" : "Subir logo"}
                  <input
                    ref={fileInput}
                    name="logo"
                    type="file"
                    className="sr-only"
                    accept="image/png,image/jpeg,image/webp"
                    required={!walletBrand.logoSrc}
                    onInvalid={(e) => e.currentTarget.setCustomValidity("Sube tu logo para guardar la tarjeta")}
                    onChange={(e) => {
                      e.currentTarget.setCustomValidity("");
                      const f = e.target.files?.[0];
                      setPreview(f ? URL.createObjectURL(f) : null);
                      setWalletPreview(null);
                      setSuggestion(null);
                      if (f) prepare("tidy");
                    }}
                  />
                </label>
                {aiEnabled && (
                  <button type="button" className="pill-btn ghost" disabled={busy || !preview} onClick={() => prepare("ai")}>
                    {aiBusy ? "Adecuando…" : "Adecuar"}
                  </button>
                )}
              </div>
            </div>
            <span className="hint-line">{walletBrand.logoSrc ? "" : "Obligatorio. "}PNG, JPG o WEBP. Se ve mejor horizontal y sin fondo.</span>
          </div>

          {aiBusy && <LogoProgress />}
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
        </Panel>

        <Panel
          title="Colores"
          summary={
            <>
              <i className="dot" style={{ background: color }} aria-hidden="true" />
              {color.toUpperCase()}
            </>
          }
        >
          <input type="hidden" name="color" value={color} />
          <div className="color-top">
            <span className="color-big" style={{ background: color }} aria-hidden="true">
              <b style={{ color: brand.textColor }}>Aa</b>
            </span>
            <label className="hex">
              <span className="f-label">Fondo del pase</span>
              <input
                value={hexDraft ?? color.toUpperCase()}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setHexDraft(v);
                  const h = (v.startsWith("#") ? v : `#${v}`).toLowerCase();
                  if (HEX.test(h)) setColor(h);
                }}
                onBlur={() => setHexDraft(null)}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
                aria-label="Código del color (por ejemplo #C8102E)"
              />
            </label>
          </div>
          <div className="swatches" role="group" aria-label="Colores sugeridos">
            {PALETTE.map((c) => (
              <button key={c.hex} type="button" className="swatch" style={{ background: c.hex }} aria-label={c.name} title={c.name} aria-pressed={color.toLowerCase() === c.hex} onClick={() => setColor(c.hex)} />
            ))}
            <label className={`swatch custom${PALETTE.some((c) => c.hex === color.toLowerCase()) ? "" : " on"}`} title="Otro color">
              <span className="sr-only">Elegir otro color</span>
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </label>
          </div>
          <span className="hint-line">El texto de la tarjeta cambia a blanco o negro solo, para que siempre se lea.</span>
        </Panel>

        <Panel title="Sellos" summary={stampOf(stamp).name}>
          <input type="hidden" name="stamp" value={stamp} />
          <div className="stamps" role="group" aria-label="Sello de las casillas">
            {STAMP_LIST.map((s) => (
              <button key={s.id} type="button" className="stamp-opt" style={{ background: color }} aria-pressed={stamp === s.id} aria-label={s.name} title={s.name} onClick={() => setStamp(s.id)}>
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="50" fill={brand.textColor} />
                  <path d={s.path} fill={color} fillRule="evenodd" transform={s.size === 1 ? undefined : `translate(50 50) scale(${s.size}) translate(-50 -50)`} />
                </svg>
              </button>
            ))}
          </div>
          <span className="hint-line">Es el dibujo de cada visita ya sellada. Se ve igual en la tarjeta web y en Apple Wallet.</span>
        </Panel>

        <Panel title="Premio y visitas" summary={`${required} visitas · ${reward.trim() || "sin premio"}`}>
          <label className="f">
            <span className="f-label">Premio</span>
            <input name="rewardName" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="Ej. Café gratis" required maxLength={80} />
          </label>
          <div className="pair">
            {stampsLocked ? (
              <p className="note-box">
                Visitas para el premio: <strong>{program?.stampsRequired}</strong>. Ya hay sellos registrados, así que no se puede cambiar. Para otro número, archiva esta tarjeta y crea una nueva.
              </p>
            ) : (
              <div className="f">
                <span className="f-label" id="l-visitas">
                  Visitas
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
              </div>
            )}
            <label className="f">
              <span className="f-label">Espera (min)</span>
              <input id="f-cooldown" name="cooldownMinutes" type="number" min={0} max={1440} value={cooldown} onChange={(e) => setCooldown(e.target.value)} required />
            </label>
          </div>
          <span className="hint-line">
            Entre {MIN_STAMPS} y {MAX_STAMPS} visitas; la última casilla es el premio. «Espera» son los minutos entre dos sellos del mismo cliente (0 = sin límite).
          </span>
        </Panel>

        <Panel title="Compartir" summary={shareView === "qr" ? "Código QR" : "Enlace"}>
          <span className="hint-line first">Ponlo en tu mostrador o mándalo por WhatsApp. Ahí tus clientes se registran y guardan su tarjeta.</span>
          <div className="segmented wide" role="group" aria-label="Cómo compartir">
            <button type="button" aria-pressed={shareView === "link"} onClick={() => setShareView("link")}>
              Enlace
            </button>
            <button type="button" aria-pressed={shareView === "qr"} onClick={() => setShareView("qr")}>
              Código QR
            </button>
          </div>
          {shareView === "link" ? (
            <div className="link-row">
              <code>{publicUrl}</code>
              <button type="button" className="pill-btn small" onClick={copyLink}>
                <Icon name={copied ? "check" : "copy"} size={14} />
                {copied ? "Copiado" : "Copiar"}
              </button>
            </div>
          ) : (
            <div className="share-qr">
              <svg className="qr-box" viewBox={`0 0 ${shareQr.size + QUIET * 2} ${shareQr.size + QUIET * 2}`} shapeRendering="crispEdges" role="img" aria-label="Código QR para registrarse">
                <rect width="100%" height="100%" fill="#fff" />
                <path transform={`translate(${QUIET} ${QUIET})`} d={shareQr.path} fill="#000" />
              </svg>
              <div className="qr-actions">
                <button type="button" className="pill-btn small" onClick={downloadQrPng}>
                  <Icon name="download" size={14} />
                  Descargar PNG
                </button>
                <button type="button" className="pill-btn small" onClick={downloadQrSvg}>
                  <Icon name="download" size={14} />
                  Descargar SVG
                </button>
              </div>
              <span className="hint-line">Al escanearlo se abre el mismo enlace. Imprímelo en tu mostrador o en un cartel.</span>
            </div>
          )}
        </Panel>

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
