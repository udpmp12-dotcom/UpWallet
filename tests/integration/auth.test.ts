import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { requireRole } from "@/lib/auth/permissions";
import { destroySession, getSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { createStaffAction, loginOwnerAction, loginStaffAction, logoutAction, setStaffActiveAction } from "@/modules/staff/actions";
import { authenticateOwner, authenticateStaff, listStaff } from "@/modules/staff/service";
import { signupAction } from "@/modules/tenants/actions";
import { createTenantWithOwner } from "@/modules/tenants/service";
import { adminSql, makeStaff, makeTenant } from "../helpers/db";
import { ctx, redirectOf, setClientIp } from "../helpers/request-context";
import { asOwner, asStaff, form, logout } from "../helpers/session";

const BAD = "Credenciales invalidas";

describe("alta de negocio", () => {
  it("crea negocio y dueno; el password queda como hash", async () => {
    const t = await makeTenant();
    const [row] = await adminSql().unsafe(`select secret_hash, role, email from staff where id = $1`, [t.ownerId]);
    expect(row).toMatchObject({ role: "owner", email: t.email });
    expect(row!.secret_hash).toMatch(/^scrypt\$/);
    expect(row!.secret_hash).not.toContain(t.password);
  });
  it("slug o email repetidos se rechazan con un mensaje generico (no revela cual)", async () => {
    const t = await makeTenant();
    const input = { tenantName: "X", ownerName: "Y", password: "TestPass-2026-local" };
    const dupSlug = await createTenantWithOwner({ ...input, slug: t.slug, email: `otro-${Date.now()}@t.local` }).catch((e) => e);
    const dupMail = await createTenantWithOwner({ ...input, slug: `otro-${Date.now()}`, email: t.email }).catch((e) => e);
    for (const e of [dupSlug, dupMail]) {
      expect(e).toBeInstanceOf(AppError);
      expect(e.message).toBe("El negocio o el email ya estan registrados");
    }
  });
});

describe("login de dueno", () => {
  it("acepta credenciales validas (email sin importar mayusculas) y devuelve el negocio", async () => {
    const t = await makeTenant();
    expect(await authenticateOwner(t.email.toUpperCase(), t.password)).toEqual({ tenantId: t.tenantId, staffId: t.ownerId, role: "owner" });
  });
  it("password incorrecto o usuario inexistente dan null", async () => {
    const t = await makeTenant();
    expect(await authenticateOwner(t.email, "mala-password")).toBeNull();
    expect(await authenticateOwner("nadie@test.local", t.password)).toBeNull();
  });
  it("tras 5 fallos se bloquea AUN con el password correcto; al vencer el bloqueo vuelve a entrar", async () => {
    const t = await makeTenant();
    for (let i = 0; i < 5; i++) expect(await authenticateOwner(t.email, "mala")).toBeNull();
    expect(await authenticateOwner(t.email, t.password)).toBeNull();
    const [r] = await adminSql().unsafe(`select failed_attempts, locked_until > now() as locked from staff where id = $1`, [t.ownerId]);
    expect(r).toMatchObject({ failed_attempts: 5, locked: true });

    await adminSql().unsafe(`update staff set locked_until = now() - interval '1 second' where id = $1`, [t.ownerId]);
    expect(await authenticateOwner(t.email, t.password)).not.toBeNull();
    const [after] = await adminSql().unsafe(`select failed_attempts, locked_until from staff where id = $1`, [t.ownerId]);
    expect(after).toMatchObject({ failed_attempts: 0, locked_until: null });
  });
  it("un login exitoso reinicia el contador de fallos", async () => {
    const t = await makeTenant();
    await authenticateOwner(t.email, "mala");
    await authenticateOwner(t.email, "mala");
    expect(await authenticateOwner(t.email, t.password)).not.toBeNull();
    expect((await adminSql().unsafe(`select failed_attempts from staff where id = $1`, [t.ownerId]))[0]!.failed_attempts).toBe(0);
  });
  it("un owner desactivado no entra", async () => {
    const t = await makeTenant();
    await adminSql().unsafe(`update staff set active = false where id = $1`, [t.ownerId]);
    expect(await authenticateOwner(t.email, t.password)).toBeNull();
  });
});

describe("login de empleado", () => {
  it("entra con negocio + usuario + PIN", async () => {
    const t = await makeTenant();
    const s = await makeStaff(t.tenantId, "juan", "482915");
    expect(await authenticateStaff(t.slug, "juan", "482915")).toEqual({ tenantId: t.tenantId, staffId: s.staffId, role: "staff" });
  });
  it("PIN malo, usuario inexistente, negocio inexistente: null", async () => {
    const t = await makeTenant();
    await makeStaff(t.tenantId, "juan", "482915");
    expect(await authenticateStaff(t.slug, "juan", "000000")).toBeNull();
    expect(await authenticateStaff(t.slug, "nadie", "482915")).toBeNull();
    expect(await authenticateStaff("no-existe-x", "juan", "482915")).toBeNull();
  });
  it("el mismo usuario de OTRO negocio no sirve", async () => {
    const [a, b] = [await makeTenant(), await makeTenant()];
    await makeStaff(a.tenantId, "juan", "111111");
    await makeStaff(b.tenantId, "juan", "222222");
    expect(await authenticateStaff(a.slug, "juan", "222222")).toBeNull();
    expect(await authenticateStaff(b.slug, "juan", "111111")).toBeNull();
    expect(await authenticateStaff(b.slug, "juan", "222222")).not.toBeNull();
  });
  it("un owner no puede entrar por el login de empleados", async () => {
    const t = await makeTenant();
    expect(await authenticateStaff(t.slug, t.email, "123456")).toBeNull();
  });
  it("empleado desactivado no entra y se bloquea tras 5 fallos", async () => {
    const t = await makeTenant();
    const s = await makeStaff(t.tenantId, "juan", "482915");
    for (let i = 0; i < 5; i++) await authenticateStaff(t.slug, "juan", "000000");
    expect(await authenticateStaff(t.slug, "juan", "482915")).toBeNull();
    await adminSql().unsafe(`update staff set locked_until = null, failed_attempts = 0 where id = $1`, [s.staffId]);
    expect(await authenticateStaff(t.slug, "juan", "482915")).not.toBeNull();
    await adminSql().unsafe(`update staff set active = false where id = $1`, [s.staffId]);
    expect(await authenticateStaff(t.slug, "juan", "482915")).toBeNull();
  });
});

describe("sesiones", () => {
  it("la cookie lleva un token aleatorio y en la DB solo queda su hash", async () => {
    const t = await makeTenant();
    await asOwner(t);
    const token = ctx.cookies.get("session")!;
    expect(token.length).toBeGreaterThanOrEqual(40);
    const rows = await adminSql().unsafe(`select token_hash from sessions where tenant_id = $1`, [t.tenantId]);
    expect(rows.map((r) => r.token_hash)).toContain(createHash("sha256").update(token).digest("hex"));
    expect(rows.map((r) => r.token_hash)).not.toContain(token);
  });
  it("getSession resuelve la sesion; sin cookie o con cookie falsa es null", async () => {
    const t = await makeTenant();
    await asOwner(t);
    expect(await getSession()).toEqual({ staffId: t.ownerId, tenantId: t.tenantId, role: "owner" });
    ctx.cookies.set("session", "token-inventado");
    expect(await getSession()).toBeNull();
    logout();
    expect(await getSession()).toBeNull();
  });
  it("expira (empleado 12 h, dueno 7 dias) y se invalida al desactivar al empleado", async () => {
    const t = await makeTenant();
    const s = await makeStaff(t.tenantId);
    await asStaff(t.tenantId, s.staffId);
    const [row] = await adminSql().unsafe(`select extract(epoch from (expires_at - now())) as secs from sessions where staff_id = $1`, [s.staffId]);
    expect(Number(row!.secs)).toBeGreaterThan(11.9 * 3600);
    expect(Number(row!.secs)).toBeLessThanOrEqual(12 * 3600);
    await asOwner(t);
    const [own] = await adminSql().unsafe(`select extract(epoch from (expires_at - now())) as secs from sessions where staff_id = $1`, [t.ownerId]);
    expect(Number(own!.secs)).toBeGreaterThan(6.9 * 86400);

    await asStaff(t.tenantId, s.staffId);
    expect(await getSession()).not.toBeNull();
    await adminSql().unsafe(`update sessions set expires_at = now() - interval '1 second' where staff_id = $1`, [s.staffId]);
    expect(await getSession()).toBeNull();
    await asStaff(t.tenantId, s.staffId);
    await adminSql().unsafe(`update staff set active = false where id = $1`, [s.staffId]);
    expect(await getSession()).toBeNull();
  });
  it("cerrar sesion borra la fila y la cookie", async () => {
    const t = await makeTenant();
    await asOwner(t);
    await destroySession();
    expect(ctx.cookies.has("session")).toBe(false);
    expect((await adminSql().unsafe(`select count(*)::int as n from sessions where tenant_id = $1`, [t.tenantId]))[0]!.n).toBe(0);
  });
  it("la sesion de un negocio no da acceso a los datos de otro", async () => {
    const [a, b] = [await makeTenant(), await makeTenant()];
    await makeStaff(b.tenantId, "secreto");
    await asOwner(a);
    const { tenantId } = await requireRole("owner");
    expect(tenantId).toBe(a.tenantId);
    expect((await listStaff(tenantId)).map((s) => s.username)).not.toContain("secreto");
  });
});

describe("permisos (requireRole)", () => {
  it("sin sesion redirige a /login", async () => {
    expect(await redirectOf(() => requireRole("owner"))).toBe("/login");
  });
  it("un empleado no pasa donde se exige owner; un owner si puede donde se acepta staff", async () => {
    const t = await makeTenant();
    const s = await makeStaff(t.tenantId);
    await asStaff(t.tenantId, s.staffId);
    expect(await redirectOf(() => requireRole("owner"))).toBe("/login");
    expect((await requireRole("staff", "owner")).role).toBe("staff");
    await asOwner(t);
    expect((await requireRole("staff", "owner")).role).toBe("owner");
  });
});

describe("acciones de autenticacion", () => {
  it("signupAction crea el negocio, abre sesion y redirige al dashboard", async () => {
    setClientIp("10.0.0.1");
    const n = `su${Date.now().toString(36)}`;
    const to = await redirectOf(() => signupAction({}, form({ tenantName: "Mi Cafe", slug: `neg-${n}`, ownerName: "Ana", email: `${n}@test.local`, password: "TestPass-2026-local" })));
    expect(to).toBe("/dashboard");
    expect(ctx.cookies.has("session")).toBe(true);
    const session = await getSession();
    expect(session?.role).toBe("owner");
    await adminSql().unsafe(`delete from tenants where id = $1`, [session!.tenantId]);
  });
  it("signupAction devuelve el primer error de validacion y no crea nada", async () => {
    const r = await signupAction({}, form({ tenantName: "X", slug: "admin", ownerName: "Ana", email: "mal", password: "corta" }));
    expect(r.error).toBeTruthy();
    expect(ctx.cookies.size).toBe(0);
  });
  it("loginOwnerAction: mismo mensaje para password malo, usuario inexistente y datos invalidos", async () => {
    const t = await makeTenant();
    const msgs = [
      (await loginOwnerAction({}, form({ email: t.email, password: "mala" }))).error,
      (await loginOwnerAction({}, form({ email: "nadie@test.local", password: "x" }))).error,
      (await loginOwnerAction({}, form({ email: "no-es-email", password: "x" }))).error,
      (await loginOwnerAction({}, form({}))).error,
    ];
    expect(new Set(msgs)).toEqual(new Set([BAD]));
    expect(ctx.cookies.size).toBe(0);
  });
  it("loginOwnerAction entra y manda al dashboard; un bloqueado recibe el MISMO mensaje que un password malo", async () => {
    const t = await makeTenant();
    expect(await redirectOf(() => loginOwnerAction({}, form({ email: t.email, password: t.password })))).toBe("/dashboard");
    logout();
    for (let i = 0; i < 5; i++) await loginOwnerAction({}, form({ email: t.email, password: "mala" }));
    expect((await loginOwnerAction({}, form({ email: t.email, password: t.password }))).error).toBe(BAD);
  });
  it("loginStaffAction manda al scanner", async () => {
    const t = await makeTenant();
    await makeStaff(t.tenantId, "juan", "482915");
    expect(await redirectOf(() => loginStaffAction({}, form({ tenantSlug: t.slug, username: "juan", pin: "482915" })))).toBe("/scan");
    expect((await getSession())?.role).toBe("staff");
    logout();
    expect((await loginStaffAction({}, form({ tenantSlug: t.slug, username: "juan", pin: "000000" }))).error).toBe(BAD);
  });
  it("logoutAction cierra la sesion y redirige", async () => {
    const t = await makeTenant();
    await asOwner(t);
    expect(await redirectOf(() => logoutAction())).toBe("/login");
    expect(await getSession()).toBeNull();
  });
});

describe("gestion de personal (acciones)", () => {
  it("solo el dueno crea empleados; un empleado es redirigido", async () => {
    const t = await makeTenant();
    await asOwner(t);
    expect(await createStaffAction({}, form({ name: "Pepe", username: "pepe", pin: "123456" }))).toEqual({});
    const s = await makeStaff(t.tenantId, "otro");
    await asStaff(t.tenantId, s.staffId);
    expect(await redirectOf(() => createStaffAction({}, form({ name: "Mala", username: "mala", pin: "123456" })))).toBe("/login");
    expect((await listStaff(t.tenantId)).map((x) => x.username)).not.toContain("mala");
  });
  it("usuario repetido en el mismo negocio da error; en otro negocio esta permitido", async () => {
    const [a, b] = [await makeTenant(), await makeTenant()];
    await asOwner(a);
    await createStaffAction({}, form({ name: "Pepe", username: "pepe", pin: "123456" }));
    expect((await createStaffAction({}, form({ name: "Pepe 2", username: "pepe", pin: "654321" }))).error).toBe("Ese usuario ya existe");
    await asOwner(b);
    expect(await createStaffAction({}, form({ name: "Pepe", username: "pepe", pin: "123456" }))).toEqual({});
  });
  it("el tenantId siempre sale de la sesion: no se puede crear personal en otro negocio", async () => {
    const [a, b] = [await makeTenant(), await makeTenant()];
    await asOwner(a);
    await createStaffAction({}, form({ name: "Intruso", username: "intruso", pin: "123456", tenantId: b.tenantId }));
    expect((await listStaff(b.tenantId)).map((x) => x.username)).not.toContain("intruso");
    expect((await listStaff(a.tenantId)).map((x) => x.username)).toContain("intruso");
  });
  it("desactivar empleados: no puede tocar a owners ni a empleados de otro negocio", async () => {
    const [a, b] = [await makeTenant(), await makeTenant()];
    const sb = await makeStaff(b.tenantId, "bb");
    await asOwner(a);
    await setStaffActiveAction(a.ownerId, false); // owner propio: no debe desactivarse
    await setStaffActiveAction(sb.staffId, false); // empleado de otro negocio: sin efecto
    const rows = await adminSql().unsafe(`select id, active from staff where id = any($1)`, [[a.ownerId, sb.staffId]]);
    expect(rows.every((r) => r.active === true)).toBe(true);
  });
});
