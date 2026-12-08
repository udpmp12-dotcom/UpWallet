"use client";
import { useEffect, useMemo, useState } from "react";
import { qrMatrix } from "@/lib/qr-matrix";
import { refreshQrAction } from "@/modules/customers/actions";
import { QrFullscreen } from "./qr-fullscreen";
import { QrSymbol } from "./qr-symbol";

const REFRESH_MS = 45_000; // el QR vence a los 90 s

/**
 * QR que se renueva solo: una captura de pantalla deja de servir en poco tiempo. Vive dentro de la tarjeta y al tocarlo
 * se abre a pantalla completa (en el celular el de la tarjeta mide ~1,8 cm: pequeno para un escaner).
 */
export function LiveQr({ tenantSlug, token, initialPayload }: { tenantSlug: string; token: string; initialPayload: string }) {
  const [payload, setPayload] = useState(initialPayload);
  const [stale, setStale] = useState(false);
  const [open, setOpen] = useState(false);
  const matrix = useMemo(() => qrMatrix(payload), [payload]);

  useEffect(() => {
    const refresh = async () => {
      const res = await refreshQrAction(tenantSlug, token);
      if ("payload" in res) {
        setPayload(res.payload);
        setStale(false);
      } else {
        setStale(true);
      }
    };
    const id = setInterval(refresh, REFRESH_MS);
    // Al volver a la pestana el temporizador pudo haberse pausado
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tenantSlug, token]);

  return (
    <>
      <button type="button" className={`lc-qr-btn${stale ? " stale" : ""}`} onClick={() => setOpen(true)} aria-label="Ampliar el código QR">
        <QrSymbol matrix={matrix} payload={payload} />
        {stale && <span className="lc-qr-stale">Sin conexión</span>}
      </button>
      <span className="lc-sr" role="status">
        {stale ? "No pudimos actualizar el código. Revisa tu conexión." : ""}
      </span>
      {open && <QrFullscreen matrix={matrix} onClose={() => setOpen(false)} />}
    </>
  );
}
