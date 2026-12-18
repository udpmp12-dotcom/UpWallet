import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Términos y condiciones | UpWallet",
  description: "Condiciones de uso de la plataforma de tarjetas de lealtad UpWallet.",
};

export default function TermsPage() {
  return (
    <article>
      <h1>Términos y condiciones</h1>
      <p className="legal-date">Última actualización: {SITE.updated}</p>

      <p>
        Estos términos regulan el uso de UpWallet ({SITE.url}). Al crear una cuenta o usar el servicio, aceptas estas condiciones.
      </p>

      <h2>1. El servicio</h2>
      <p>
        UpWallet permite a un negocio crear tarjetas de lealtad digitales, entregarlas a sus clientes por enlace o código QR, guardarlas en
        Apple Wallet y Google Wallet, y registrar visitas y premios con un escáner.
      </p>

      <h2>2. Cuentas</h2>
      <ul>
        <li>Debes dar información verdadera y mantener segura tu contraseña. Eres responsable de lo que ocurra en tu cuenta.</li>
        <li>El dueño del negocio decide qué empleados tienen acceso y es responsable de sus acciones en el sistema.</li>
        <li>Debes tener capacidad legal para contratar y usar el servicio en nombre de tu negocio.</li>
      </ul>

      <h2>3. Planes y pagos</h2>
      <ul>
        <li>Algunos planes son de pago y se cobran por suscripción recurrente a través de Stripe.</li>
        <li>Puedes cancelar cuando quieras desde Facturación; el plan sigue activo hasta el final del periodo ya pagado.</li>
        <li>Los límites de cada plan (clientes, empleados y otras funciones) se muestran en tu panel y pueden actualizarse con aviso previo.</li>
      </ul>

      <h2>4. Uso aceptable</h2>
      <p>No puedes usar UpWallet para:</p>
      <ul>
        <li>actividades ilegales o engañosas, ni para registrar visitas falsas o abusar de los premios;</li>
        <li>vulnerar la seguridad del servicio, acceder a datos de otros negocios o saturar la plataforma;</li>
        <li>subir contenido que infrinja derechos de terceros, sea ofensivo o contenga código malicioso.</li>
      </ul>

      <h2>5. Tu contenido y tus clientes</h2>
      <p>
        Conservas los derechos sobre tu logo, tu marca y los datos de tus clientes. Nos autorizas a usarlos solo para prestarte el servicio.
        Declaras que tienes derecho a usar el logo que subes y que informas a tus clientes sobre el tratamiento de sus datos, conforme a
        nuestro <a href="/privacidad">aviso de privacidad</a> y a la ley aplicable.
      </p>

      <h2>6. Servicios de terceros</h2>
      <p>
        El servicio depende de Apple Wallet, Google Wallet, Stripe y otros proveedores. No controlamos sus políticas ni su disponibilidad.
        Google puede revisar las tarjetas antes de mostrarlas, y Apple y Google pueden cambiar sus requisitos.
      </p>

      <h2>7. Disponibilidad</h2>
      <p>
        Procuramos que el servicio funcione de forma continua, pero no garantizamos que esté libre de interrupciones o errores. Podemos
        realizar mantenimiento o cambios con o sin aviso previo.
      </p>

      <h2>8. Limitación de responsabilidad</h2>
      <p>
        En la medida permitida por la ley, UpWallet no es responsable de daños indirectos, pérdida de ingresos o de clientes derivados del
        uso del servicio. Nuestra responsabilidad total se limita a lo que hayas pagado por el servicio en los últimos 3 meses.
      </p>

      <h2>9. Suspensión y terminación</h2>
      <p>
        Puedes dejar de usar UpWallet y cerrar tu cuenta en cualquier momento. Podemos suspender o cancelar cuentas que incumplan estos
        términos. Al terminar, tus datos se tratan según el aviso de privacidad.
      </p>

      <h2>10. Cambios</h2>
      <p>
        Podemos actualizar estos términos. Publicaremos la versión vigente en esta página con su fecha. Si sigues usando el servicio
        después del cambio, aceptas los nuevos términos.
      </p>

      <h2>11. Ley aplicable y contacto</h2>
      <p>
        UpWallet es operado por {SITE.owner}, con domicilio en {SITE.address}. Estos términos se rigen por las leyes de los Estados
        Unidos Mexicanos. Para cualquier duda escribe a{" "}
        <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a> o llama al <a href={`tel:${SITE.phoneHref}`}>{SITE.phone}</a>.
      </p>
    </article>
  );
}
