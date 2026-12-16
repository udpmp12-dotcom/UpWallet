import { describe, expect, it } from "vitest";
import { getSession } from "@/lib/auth/session";
import { forgotPasswordAction, resetPasswordAction } from "@/modules/staff/actions";
import { createPasswordReset, resetPassword } from "@/modules/staff/password-reset";
import { authenticateOwner } from "@/modules/staff/service";
import { adminSql, makeTenant } from "../helpers/db";
import { flushAfter, redirectOf, setClientIp } from "../helpers/request-context";
import { asOwner, form } from "../helpers/session";

const NEW = "OtraClave-2026-nueva";

describe("recuperar contrasena", () => {
  it("un email que no existe no genera enlace", async () => {
    expect(await createPasswordReset("nadie@test.local")).toBeNull();
  });

  it("con el enlace se cambia la contrasena: la vieja deja de servir y la nueva entra", async () => {
    const t = await makeTenant();
    const { token } = (await createPasswordReset(t.email.toUpperCase()))!;
    expect(await resetPassword(token, NEW)).toBe(true);
    expect(await authenticateOwner(t.email, t.password)).toBeNull();
    expect(await authenticateOwner(t.email, NEW)).toMatchObject({ tenantId: t.tenantId });
  });

  it("el enlace sirve una sola vez", async () => {
    const t = await makeTenant();
    const { token } = (await createPasswordReset(t.email))!;
    expect(await resetPassword(token, NEW)).toBe(true);
    expect(await resetPassword(token, "Tercera-clave-2026")).toBe(false);
    expect(await authenticateOwner(t.email, NEW)).not.toBeNull();
  });

  it("un enlace nuevo invalida el anterior", async () => {
    const t = await makeTenant();
    const first = (await createPasswordReset(t.email))!.token;
    const second = (await createPasswordReset(t.email))!.token;
    expect(await resetPassword(first, NEW)).toBe(false);
    expect(await resetPassword(second, NEW)).toBe(true);
  });

  it("un enlace vencido no sirve", async () => {
    const t = await makeTenant();
    const { token } = (await createPasswordReset(t.email))!;
    await adminSql().unsafe(`update password_resets set expires_at = now() - interval '1 minute' where tenant_id = $1`, [t.tenantId]);
    expect(await resetPassword(token, NEW)).toBe(false);
    expect(await authenticateOwner(t.email, t.password)).not.toBeNull();
  });

  it("un token inventado no sirve", async () => {
    expect(await resetPassword("no-existe", NEW)).toBe(false);
  });

  it("cierra las sesiones abiertas y quita el bloqueo por intentos fallidos", async () => {
    const t = await makeTenant();
    await asOwner(t);
    expect(await getSession()).not.toBeNull();
    await adminSql().unsafe(`update staff set failed_attempts = 5, locked_until = now() + interval '15 minutes' where id = $1`, [t.ownerId]);

    const { token } = (await createPasswordReset(t.email))!;
    expect(await resetPassword(token, NEW)).toBe(true);

    const rows = await adminSql().unsafe(`select count(*)::int as n from sessions where staff_id = $1`, [t.ownerId]);
    expect(rows[0]!.n).toBe(0);
    expect(await authenticateOwner(t.email, NEW)).not.toBeNull(); // ya no esta bloqueado
  });

  it("no guarda el token: solo su hash", async () => {
    const t = await makeTenant();
    const { token } = (await createPasswordReset(t.email))!;
    const rows = await adminSql().unsafe(`select token_hash from password_resets where tenant_id = $1`, [t.tenantId]);
    expect(rows[0]!.token_hash).not.toBe(token);
    expect(rows[0]!.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("acciones", () => {
  it("pedir el enlace responde igual exista o no el email", async () => {
    const t = await makeTenant();
    setClientIp("10.9.0.1");
    const known = await forgotPasswordAction({}, form({ email: t.email }));
    const unknown = await forgotPasswordAction({}, form({ email: "nadie@test.local" }));
    await flushAfter();
    expect(known).toEqual({ sent: true });
    expect(unknown).toEqual({ sent: true });
  });

  it("rechaza un email mal escrito y limita los intentos por email", async () => {
    setClientIp("10.9.0.2");
    expect(await forgotPasswordAction({}, form({ email: "no-es-email" }))).toEqual({ error: "Escribe un email valido" });
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await forgotPasswordAction({}, form({ email: "limite@test.local" })));
    expect(results[3]!.error).toMatch(/Demasiados/);
  });

  it("cambiar la contrasena: valida, confirma y redirige al login", async () => {
    const t = await makeTenant();
    setClientIp("10.9.0.3");
    const { token } = (await createPasswordReset(t.email))!;
    expect(await resetPasswordAction(token, {}, form({ password: "corta", confirm: "corta" }))).toEqual({ error: "Minimo 10 caracteres" });
    expect(await resetPasswordAction(token, {}, form({ password: NEW, confirm: "distinta-clave-1" }))).toEqual({ error: "Las contraseñas no coinciden" });
    expect(await redirectOf(() => resetPasswordAction(token, {}, form({ password: NEW, confirm: NEW })))).toBe("/login?cambiada=1");
    expect(await resetPasswordAction(token, {}, form({ password: NEW, confirm: NEW }))).toEqual({ error: "Este enlace ya no sirve. Pide uno nuevo" });
  });
});
