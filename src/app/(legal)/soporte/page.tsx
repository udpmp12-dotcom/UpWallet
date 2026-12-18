import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Soporte | UpWallet",
  description: "Ayuda con tu tarjeta de lealtad de UpWallet: cómo guardarla en Apple Wallet o Google Wallet, cuenta y facturación.",
};

export default function SupportPage() {
  return (
    <article>
      <h1>Soporte</h1>
      <p>
        ¿Necesitas ayuda con una tarjeta de lealtad o con tu cuenta? Escríbenos a{" "}
        <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a> y te respondemos lo antes posible. Incluye el nombre del negocio y,
        si puedes, una captura de pantalla de lo que ves.
      </p>
      <p>
        También puedes llamarnos al <a href={`tel:${SITE.phoneHref}`}>{SITE.phone}</a>.
      </p>

      <h2>Si eres cliente de un negocio</h2>
      <h3>¿Cómo guardo mi tarjeta en el teléfono?</h3>
      <p>
        Abre el enlace que te dio el negocio y pulsa <strong>Agregar a Apple Wallet</strong> (iPhone) o{" "}
        <strong>Agregar a Google Wallet</strong> (Android). La tarjeta queda guardada y se actualiza sola cuando sumas una visita.
      </p>
      <h3>Perdí mi enlace o cambié de teléfono</h3>
      <p>
        Pide al negocio que te comparta tu tarjeta otra vez. Tus visitas están guardadas con el negocio, no en el teléfono.
      </p>
      <h3>Mi visita no se registró</h3>
      <p>
        Muestra el código QR de tu tarjeta al empleado para que lo escanee. Si ya lo hiciste y no aparece, avísale al negocio: puede
        revisar el movimiento desde su panel.
      </p>
      <h3>Quiero que borren mis datos</h3>
      <p>
        Escríbenos a <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>. Más detalle en el{" "}
        <a href="/privacidad">aviso de privacidad</a>.
      </p>

      <h2>Si eres dueño de un negocio</h2>
      <h3>Olvidé mi contraseña</h3>
      <p>
        Usa <a href="/olvide">recuperar contraseña</a>. Te llegará un enlace por correo para crear una nueva.
      </p>
      <h3>¿Cómo cambio mi logo o el color de la tarjeta?</h3>
      <p>
        Entra a <strong>Tarjetas</strong> en tu panel. Ahí subes tu logo, eliges el color y ves cómo queda en Apple Wallet y en la tarjeta
        web antes de guardar. El botón <strong>Adecuar</strong> acomoda tu logo para que se vea mejor en la tarjeta.
      </p>
      <h3>¿Cómo cancelo o cambio mi plan?</h3>
      <p>
        En <strong>Facturación</strong> puedes ver tu plan, descargar facturas y cancelar o cambiar la suscripción desde el portal de pagos.
      </p>
    </article>
  );
}
