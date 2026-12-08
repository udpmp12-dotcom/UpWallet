"use client";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { reissueCardLinkAction } from "@/modules/customers/actions";
import {
  lookupByPhoneAction,
  lookupByQrAction,
  redeemAction,
  stampAction,
  type ScanResult,
} from "@/modules/transactions/actions";
import type { CardSummary } from "@/modules/transactions/service";

type View =
  | { kind: "idle" }
  | { kind: "scanning" }
  | { kind: "busy" }
  | { kind: "card"; card: CardSummary; key: string; error?: string }
  | { kind: "done"; message: string; card: CardSummary }
  | { kind: "reissue"; card: CardSummary; key: string; step: "confirm" | "busy" | "link"; url?: string; qr?: string; error?: string };

const SCAN_INTERVAL_MS = 150;

export function Scanner() {
  const [view, setView] = useState<View>({ kind: "idle" });
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const viewKind = view.kind;

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const showCard = useCallback((res: ScanResult) => {
    if (res.ok) {
      setLookupError(null);
      // Nueva clave por tarjeta mostrada: un doble toque o un reintento reusa la misma
      setView({ kind: "card", card: res.card, key: crypto.randomUUID() });
    } else {
      setLookupError(res.error);
      setView({ kind: "scanning" });
    }
  }, []);

  async function startCamera() {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      setView({ kind: "scanning" });
    } catch {
      setCameraError("No se pudo abrir la cámara. Revisa los permisos o busca por teléfono.");
    }
  }

  // Bucle de lectura mientras se esta escaneando
  useEffect(() => {
    if (viewKind !== "scanning") return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let stopped = false;

    const tick = async () => {
      const video = videoRef.current;
      if (stopped) return;
      if (video && ctx && video.readyState >= 2 && video.videoWidth > 0) {
        // Se reduce el cuadro: decodifica mas rapido y basta para un QR cercano
        const scale = Math.min(1, 640 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        // LC1. = QR rotativo de la web, LC1W. = codigo estatico del pase de Wallet
        if (code && (code.data.startsWith("LC1.") || code.data.startsWith("LC1W."))) {
          stopped = true;
          setView({ kind: "busy" });
          showCard(await lookupByQrAction(code.data));
          return;
        }
      }
      setTimeout(tick, SCAN_INTERVAL_MS);
    };
    tick();
    return () => {
      stopped = true;
    };
  }, [viewKind, showCard]);

  async function act(kind: "stamp" | "redeem") {
    if (view.kind !== "card") return;
    const { card, key } = view;
    const res = await (kind === "stamp" ? stampAction : redeemAction)(card.cardId, key);
    if (res.ok) {
      navigator.vibrate?.(120);
      setView({
        kind: "done",
        card: res.card,
        message: kind === "stamp" ? "Sello agregado" : "Premio canjeado",
      });
    } else {
      setView({ ...view, error: res.error });
    }
  }

  async function searchByPhone(formData: FormData) {
    setView({ kind: "busy" });
    showCard(await lookupByPhoneAction(String(formData.get("phone") ?? "")));
  }

  async function reissue() {
    if (view.kind !== "reissue") return;
    const { card, key } = view;
    setView({ ...view, step: "busy", error: undefined });
    const res = await reissueCardLinkAction(card.cardId);
    if (!res.ok) {
      setView({ kind: "card", card, key, error: res.error });
      return;
    }
    // El QR lo escanea el cliente con la camara de su celular y abre su tarjeta
    const qr = await QRCode.toDataURL(res.url, { margin: 2, width: 260, errorCorrectionLevel: "M" });
    setView({ kind: "reissue", card, key, step: "link", url: res.url, qr });
  }

  const next = () => {
    setLookupError(null);
    setView(streamRef.current ? { kind: "scanning" } : { kind: "idle" });
  };

  const showFinder = view.kind === "idle" || view.kind === "scanning" || view.kind === "busy";

  return (
    <div className="scan-stack">
      <section className="panel scan-panel" hidden={!showFinder} aria-label="Escanear código">
        <div className={`viewfinder${viewKind === "scanning" || viewKind === "busy" ? " live" : ""}`}>
          <video ref={videoRef} playsInline muted />
          <span className="corner tl" aria-hidden="true" />
          <span className="corner tr" aria-hidden="true" />
          <span className="corner bl" aria-hidden="true" />
          <span className="corner br" aria-hidden="true" />
          {viewKind === "idle" && (
            <span className="finder-idle">
              <Icon name="scan" size={44} />
              La cámara está apagada
            </span>
          )}
          {viewKind === "busy" && <span className="finder-busy">Buscando…</span>}
        </div>

        {view.kind === "idle" && (
          <button type="button" className="primary wide" onClick={startCamera}>
            <Icon name="camera" size={20} />
            Activar cámara
          </button>
        )}
        {view.kind === "scanning" && <p className="scan-hint">Apunta al QR del cliente</p>}
        {cameraError && view.kind === "idle" && <p role="alert">{cameraError}</p>}
        {lookupError && viewKind !== "card" && <p role="alert">{lookupError}</p>}
      </section>

      {view.kind === "card" && (
        <section className="panel" aria-live="polite" aria-label="Tarjeta del cliente">
          <div className="scan-client">
            <span className="avatar big" aria-hidden="true">
              {initials(view.card.customerName)}
            </span>
            <div>
              <h2>{view.card.customerName}</h2>
              <p className="muted">{view.card.programName}</p>
            </div>
            {view.card.rewardReady && <span className="pill ready">Premio listo</span>}
          </div>
          <Progress card={view.card} />
          {view.error && <p role="alert">{view.error}</p>}
          {view.card.rewardReady ? (
            <button type="button" className="primary wide reward" onClick={() => act("redeem")}>
              <Icon name="gift" size={20} />
              Canjear: {view.card.rewardName}
            </button>
          ) : (
            <button type="button" className="primary wide" onClick={() => act("stamp")}>
              <Icon name="stamp" size={20} />
              Dar 1 sello
            </button>
          )}
          <div className="scan-secondary">
            <button type="button" className="secondary" onClick={next}>
              Cancelar
            </button>
            <button type="button" className="linklike" onClick={() => setView({ kind: "reissue", card: view.card, key: view.key, step: "confirm" })}>
              El cliente perdió su enlace
            </button>
          </div>
        </section>
      )}

      {view.kind === "reissue" && (
        <section className="panel" aria-live="polite" aria-label="Nuevo enlace de tarjeta">
          <h2>Enlace nuevo para {view.card.customerName}</h2>
          {view.step === "confirm" && (
            <>
              <p>
                Se creará un enlace nuevo y <strong>el anterior dejará de funcionar</strong>. El cliente debe estar presente.
              </p>
              <button type="button" className="primary wide" onClick={reissue}>
                Crear enlace nuevo
              </button>
              <div className="scan-secondary">
                <button type="button" className="secondary" onClick={() => setView({ kind: "card", card: view.card, key: view.key })}>
                  Volver
                </button>
              </div>
            </>
          )}
          {view.step === "busy" && <p className="muted">Creando…</p>}
          {view.step === "link" && view.qr && view.url && (
            <>
              <p>Pídele que escanee este código con la cámara de su celular:</p>
              <div className="qr-box">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={view.qr} alt="QR con el enlace de la tarjeta del cliente" width={260} height={260} />
                <p style={{ wordBreak: "break-all", fontSize: 12 }}>{view.url}</p>
              </div>
              <button type="button" className="primary wide" onClick={next}>
                Listo
              </button>
            </>
          )}
        </section>
      )}

      {view.kind === "done" && (
        <section className="panel scan-done" aria-live="polite">
          <span className="done-check" aria-hidden="true">
            <Icon name="check" size={34} />
          </span>
          <h2>{view.message}</h2>
          <p className="muted">{view.card.customerName}</p>
          <Progress card={view.card} />
          {view.card.rewardReady && <p className="pill ready">¡Premio disponible: {view.card.rewardName}!</p>}
          <button type="button" className="primary wide" onClick={next}>
            <Icon name="scan" size={20} />
            Escanear siguiente
          </button>
        </section>
      )}

      {(view.kind === "idle" || view.kind === "scanning") && (
        <section className="panel" aria-labelledby="h-tel">
          <h2 id="h-tel">Buscar por teléfono</h2>
          <form action={searchByPhone} className="search">
            <Icon name="phone" size={18} />
            <input name="phone" type="tel" inputMode="numeric" required placeholder="10 dígitos" aria-label="Teléfono del cliente" />
            <button type="submit">Buscar</button>
          </form>
        </section>
      )}
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

function Progress({ card }: { card: CardSummary }) {
  return (
    <div className="scan-progress">
      <div className="bar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, (card.balance / card.required) * 100)}%` }} />
      </div>
      <p>
        <strong>{card.balance}</strong> de {card.required} sellos
      </p>
    </div>
  );
}
