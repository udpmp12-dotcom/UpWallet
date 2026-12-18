import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Aviso de privacidad | UpWallet",
  description: "Qué datos recopila UpWallet, para qué los usa, con quién los comparte y cómo ejercer tus derechos.",
};

export default function PrivacyPage() {
  const mail = <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>;
  return (
    <article>
      <h1>Aviso de privacidad</h1>
      <p className="legal-date">Última actualización: {SITE.updated}</p>

      <p>
        UpWallet ({SITE.url}) es una plataforma que permite a negocios ofrecer tarjetas de lealtad digitales a sus clientes. Este aviso
        explica qué datos tratamos, para qué, con quién los compartimos y cómo puedes ejercer tus derechos, conforme a la Ley Federal de
        Protección de Datos Personales en Posesión de los Particulares.
      </p>

      <h2>Quién es responsable</h2>
      <ul>
        <li>
          <strong>Negocios que usan UpWallet:</strong> UpWallet es responsable de los datos de su cuenta (correo, nombre, facturación).
        </li>
        <li>
          <strong>Clientes finales:</strong> el negocio donde te registras es el responsable de tus datos de cliente. UpWallet los trata
          por cuenta del negocio, como encargado, para operar la tarjeta.
        </li>
      </ul>
      <p>
        UpWallet es operado por <strong>{SITE.owner}</strong> ({SITE.ownerRole}), con domicilio en {SITE.address}.
      </p>
      <p>
        Contacto para cualquier tema de privacidad: {mail} o al teléfono <a href={`tel:${SITE.phoneHref}`}>{SITE.phone}</a>.
      </p>

      <h2>Qué datos tratamos</h2>
      <h3>De los clientes finales</h3>
      <ul>
        <li>Nombre, teléfono y, si lo das, correo electrónico.</li>
        <li>Historial de la tarjeta: visitas registradas, premios canjeados y fechas.</li>
        <li>Un identificador único de tu tarjeta (el código QR) y el pase guardado en Apple Wallet o Google Wallet.</li>
      </ul>
      <h3>De los dueños y empleados de los negocios</h3>
      <ul>
        <li>Nombre, correo electrónico y contraseña (se guarda cifrada, nunca en texto visible).</li>
        <li>Datos del negocio: nombre, logo, color de marca y la configuración de sus tarjetas.</li>
        <li>Datos de facturación del plan, que gestiona Stripe. UpWallet no guarda números de tarjeta bancaria.</li>
        <li>Registros técnicos de seguridad, como la dirección IP, para evitar abusos y proteger las cuentas.</li>
      </ul>

      <h2>Para qué los usamos</h2>
      <ul>
        <li>Crear y mantener tu tarjeta de lealtad y registrar visitas y premios.</li>
        <li>Actualizar el pase en tu Apple Wallet o Google Wallet cuando cambia.</li>
        <li>Darle al negocio sus métricas: clientes, visitas y premios.</li>
        <li>Crear y proteger cuentas, enviar correos de recuperación de contraseña y cobrar el plan.</li>
        <li>Atender solicitudes de soporte y cumplir obligaciones legales.</li>
      </ul>
      <p>No vendemos tus datos ni los usamos para publicidad.</p>

      <h2>Con quién los compartimos</h2>
      <p>Solo con proveedores que hacen posible el servicio, y únicamente para eso:</p>
      <ul>
        <li>Vercel (alojamiento de la aplicación) y Neon (base de datos).</li>
        <li>Stripe (pagos de suscripción) y Resend (correos del sistema).</li>
        <li>Upstash (límites de uso para evitar abusos).</li>
        <li>Apple y Google, cuando guardas la tarjeta en su Wallet: reciben los datos que aparecen en el pase.</li>
        <li>
          n8n y OpenAI, solo cuando un dueño usa el botón <strong>Adecuar</strong> del logo: reciben la imagen del logo y el color de la
          tarjeta, no datos de clientes.
        </li>
      </ul>
      <p>También podemos compartir datos si una autoridad competente lo exige conforme a la ley.</p>

      <h2>Cuánto tiempo los conservamos</h2>
      <p>
        Mientras la cuenta del negocio esté activa y la tarjeta exista. Cuando se solicita la eliminación o la cuenta se cancela, borramos
        o anonimizamos los datos, salvo los que debamos conservar por obligación legal.
      </p>

      <h2>Tus derechos (ARCO)</h2>
      <p>
        Puedes <strong>acceder</strong>, <strong>rectificar</strong> o <strong>cancelar</strong> tus datos y <strong>oponerte</strong> a su
        uso. También puedes revocar tu consentimiento. Escribe a {mail} indicando tu nombre, el negocio y qué quieres hacer. Respondemos
        en un máximo de 20 días hábiles. Si eres cliente final, también puedes pedírselo directamente al negocio.
      </p>

      <h2>Seguridad</h2>
      <p>
        Usamos conexiones cifradas (HTTPS), contraseñas cifradas, códigos QR firmados y separación de los datos de cada negocio. Ningún
        sistema es infalible, pero trabajamos para proteger tu información y avisaremos si ocurre una vulneración que te afecte.
      </p>

      <h2>Cookies</h2>
      <p>
        Usamos únicamente cookies necesarias para iniciar sesión y mantener tu sesión segura. No usamos cookies de publicidad ni de
        seguimiento de terceros.
      </p>

      <h2>Cambios a este aviso</h2>
      <p>
        Si lo modificamos, publicaremos la nueva versión en esta página con su fecha de actualización. Si el cambio es importante, te lo
        avisaremos también por correo.
      </p>
    </article>
  );
}
