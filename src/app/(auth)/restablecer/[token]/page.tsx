import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { resetPasswordAction } from "@/modules/staff/actions";

export const metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <section className="panel auth-card">
        <h1>Elige una contraseña nueva</h1>
        <p className="muted">Al cambiarla se cierran las sesiones abiertas de tu cuenta.</p>
        <ActionForm
          action={resetPasswordAction.bind(null, token)}
          submit="Cambiar contraseña"
          fields={[
            { name: "password", label: "Contraseña nueva (mínimo 10 caracteres)", type: "password", autoComplete: "new-password" },
            { name: "confirm", label: "Repite la contraseña", type: "password", autoComplete: "new-password" },
          ]}
        />
      </section>
      <p className="auth-foot">
        <Link href="/olvide">Pedir otro enlace</Link>
      </p>
    </>
  );
}
