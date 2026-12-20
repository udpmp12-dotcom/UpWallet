import Link from "next/link";
import { ForgotForm } from "./forgot-form";

export default function ForgotPage() {
  return (
    <>
      <section className="panel auth-card">
        <h1>Recupera tu contraseña</h1>
        <p className="muted">Escribe el email con el que creaste tu negocio y te mandamos un enlace para elegir una contraseña nueva.</p>
        <ForgotForm />
      </section>
      <p className="auth-foot">
        <Link href="/login">← Volver a entrar</Link>
      </p>
    </>
  );
}
