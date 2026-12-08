import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { loginOwnerAction } from "@/modules/staff/actions";

export default function LoginPage() {
  return (
    <>
      <nav aria-label="Tipo de acceso" className="toggle auth-switch">
        <Link href="/login" aria-current="true">
          Soy dueño
        </Link>
        <Link href="/login/staff">Soy empleado</Link>
      </nav>
      <section className="panel auth-card">
        <h1>Bienvenido de nuevo</h1>
        <p className="muted">Entra para ver el resumen de tu negocio.</p>
        <ActionForm
          action={loginOwnerAction}
          submit="Entrar"
          fields={[
            { name: "email", label: "Email", type: "email", autoComplete: "email" },
            { name: "password", label: "Contraseña", type: "password", autoComplete: "current-password" },
          ]}
        />
      </section>
      <p className="auth-foot">
        ¿Aún no tienes cuenta? <Link href="/signup">Crear cuenta</Link>
      </p>
    </>
  );
}
