import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { loginStaffAction } from "@/modules/staff/actions";

export default function StaffLoginPage() {
  return (
    <>
      <nav aria-label="Tipo de acceso" className="toggle auth-switch">
        <Link href="/login">Soy dueño</Link>
        <Link href="/login/staff" aria-current="true">
          Soy empleado
        </Link>
      </nav>
      <section className="panel auth-card">
        <h1>Entrar al scanner</h1>
        <p className="muted">Usa el identificador de tu negocio y el PIN que te dio el dueño.</p>
        <ActionForm
          action={loginStaffAction}
          submit="Entrar"
          fields={[
            { name: "tenantSlug", label: "Negocio (identificador)" },
            { name: "username", label: "Usuario", autoComplete: "username" },
            { name: "pin", label: "PIN (6 dígitos)", type: "password", inputMode: "numeric" },
          ]}
        />
      </section>
    </>
  );
}
