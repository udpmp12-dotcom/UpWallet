import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { signupAction } from "@/modules/tenants/actions";

export default function SignupPage() {
  return (
    <>
      <section className="panel auth-card">
        <h1>Crea tu negocio</h1>
        <p className="muted">En unos minutos tendrás tu tarjeta de lealtad lista para tus clientes.</p>
        <ActionForm
          action={signupAction}
          submit="Crear negocio"
          fields={[
            { name: "tenantName", label: "Nombre del negocio", autoComplete: "organization" },
            {
              name: "slug",
              label: "Identificador",
              placeholder: "mi-cafe",
              hint: "Será parte de tu enlace: upwallet.com.mx/c/mi-cafe. Solo minúsculas, números y guiones (3 a 40 caracteres).",
            },
            { name: "ownerName", label: "Tu nombre", autoComplete: "name" },
            { name: "email", label: "Email", type: "email", autoComplete: "email" },
            { name: "password", label: "Contraseña", type: "password", autoComplete: "new-password", hint: "Mínimo 10 caracteres." },
          ]}
          afterSubmit={
            <>
              Al crear tu negocio aceptas los <Link href="/terminos">Términos</Link> y el <Link href="/privacidad">Aviso de privacidad</Link>.
            </>
          }
        />
      </section>
      <p className="auth-foot">
        ¿Ya tienes cuenta? <Link href="/login">Entrar</Link>
      </p>
    </>
  );
}
