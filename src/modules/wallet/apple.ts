import "server-only";
import { connect } from "node:http2";
import { PKPass } from "passkit-generator";
import type { AppleConfig } from "./config";
import { appleImages } from "./images";
import { toRgbString } from "@/modules/tenants/brand";
import type { PassData } from "./service";

/** Genera y firma el .pkpass de una tarjeta. `authToken` y `webServiceUrl` habilitan las actualizaciones. */
export async function buildPkpass(cfg: AppleConfig, d: PassData, opts: { authToken: string; webServiceUrl: string }): Promise<Buffer> {
  const pass = new PKPass(
    await appleImages(d.logoPng, d.brandColor, { required: d.required, balance: d.balance, textColor: d.textColor, stamp: d.stamp }, d.logoScale),
    {
      wwdr: cfg.wwdr,
      signerCert: cfg.signerCert,
      signerKey: cfg.signerKey,
      signerKeyPassphrase: cfg.signerKeyPassphrase,
    },
    {
      formatVersion: 1,
      passTypeIdentifier: cfg.passTypeId,
      teamIdentifier: cfg.teamId,
      serialNumber: d.cardId, // un pase por tarjeta; tambien identifica la tarjeta en el web service
      organizationName: d.tenantName,
      description: d.programName,
      // Sin logoText: el encabezado lleva solo el logo (el del negocio o el de por defecto), nunca el nombre en texto
      backgroundColor: toRgbString(d.brandColor),
      foregroundColor: toRgbString(d.textColor),
      labelColor: toRgbString(d.textColor),
      webServiceURL: opts.webServiceUrl,
      authenticationToken: opts.authToken,
    },
  );

  pass.type = "storeCard";
  // Sin campos primarios: el strip (la cuadricula de visitas) se dibuja detras de ellos y el texto chocaria con las casillas
  pass.headerFields.push({
    key: "balance",
    label: "VISITAS",
    value: `${d.balance}/${d.required}`,
    // Aviso en la pantalla de bloqueo cuando el valor cambia tras una visita o canje
    changeMessage: "Tus visitas ahora son %@",
  });
  pass.secondaryFields.push({ key: "customer", label: "CLIENTE", value: d.customerName });
  pass.auxiliaryFields.push({
    key: "reward",
    label: d.rewardReady ? "¡PREMIO DISPONIBLE!" : "PREMIO",
    value: d.rewardName,
  });
  pass.setBarcodes({
    format: "PKBarcodeFormatQR",
    message: d.walletCode,
    messageEncoding: "iso-8859-1",
    altText: "by UpWallet", // Wallet lo escribe debajo del QR
  });

  return pass.getAsBuffer();
}

export type PushOutcome = { token: string; status: number };

/**
 * Notificacion push a Wallet (payload vacio): el dispositivo responde pidiendo el pase actualizado.
 * La autenticacion es el certificado del Pass Type ID por TLS de cliente. Un 410 significa que el
 * token ya no es valido y hay que olvidarlo.
 */
export async function pushToDevices(cfg: AppleConfig, pushTokens: string[]): Promise<PushOutcome[]> {
  if (pushTokens.length === 0) return [];
  const session = connect(`https://${cfg.apnsHost}`, {
    cert: cfg.signerCert,
    key: cfg.signerKey,
    passphrase: cfg.signerKeyPassphrase,
  });
  session.on("error", () => undefined); // los errores de conexion se reflejan en cada request

  try {
    return await Promise.all(
      pushTokens.map(
        (token) =>
          new Promise<PushOutcome>((resolve) => {
            const req = session.request({
              ":method": "POST",
              ":path": `/3/device/${token}`,
              "apns-topic": cfg.passTypeId,
            });
            let status = 0;
            req.on("response", (h) => (status = Number(h[":status"] ?? 0)));
            req.on("error", () => resolve({ token, status: 0 }));
            req.on("close", () => resolve({ token, status }));
            req.setTimeout(10_000, () => req.close());
            req.end("{}");
          }),
      ),
    );
  } finally {
    session.close();
  }
}
