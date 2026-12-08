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
            { name: "tenantName", label: "Nombre del negocio" },
            { name: "slug", label: "Identificador (ej. mi-cafe)" },
            { name: "ownerName", label: "Tu nombre", autoComplete: "name" },
            { name: "email", label: "Email", type: "email", autoComplete: "email" },
            { name: "password", label: "Contraseña (mínimo 10 caracteres)", type: "password", autoComplete: "new-password" },
          ]}
        />
      </section>
      <p className="auth-foot">
        ¿Ya tienes cuenta? <Link href="/login">Entrar</Link>
      </p>
    </>
  );
}
