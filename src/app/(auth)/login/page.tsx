import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { loginOwnerAction } from "@/modules/staff/actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ cambiada?: string }> }) {
  const { cambiada } = await searchParams;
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
        {cambiada === "1" && (
          <p role="status" className="notice">
            <span>
              <strong>Contraseña cambiada.</strong> Ya puedes entrar con la nueva.
            </span>
          </p>
        )}
        <ActionForm
          action={loginOwnerAction}
          submit="Entrar"
          fields={[
            { name: "email", label: "Email", type: "email", autoComplete: "email" },
            { name: "password", label: "Contraseña", type: "password", autoComplete: "current-password" },
          ]}
        />
        <p className="muted">
          <Link href="/olvide">¿Olvidaste tu contraseña?</Link>
        </p>
      </section>
      <p className="auth-foot">
        ¿Aún no tienes cuenta? <Link href="/signup">Crear cuenta</Link>
      </p>
    </>
  );
}
