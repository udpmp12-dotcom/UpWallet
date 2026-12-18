import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { GET as logoRoute } from "@/app/api/brand/[tenantSlug]/logo/route";
import { AppError } from "@/lib/errors";
import { archiveProgramAction, createProgramAction, updateProgramAction } from "@/modules/programs/actions";
import { archiveProgram, createProgram, getActiveProgram, getProgram, listPrograms, updateProgram } from "@/modules/programs/service";
import { claimCard } from "@/modules/customers/service";
import { createCardAction, updateCardAction } from "@/modules/programs/card-actions";
import { saveBrandAction } from "@/modules/tenants/branding-actions";
import { deleteLogo, getBrand, getLogo, saveLogo, setBrandColor, setLogoScale } from "@/modules/tenants/service";
import { addStamp } from "@/modules/transactions/service";
import { adminSql, makeCard, makeStaff, makeTenant, makeTenantWithProgram, nextPhone } from "../helpers/db";
import { redirectOf, setClientIp } from "../helpers/request-context";
import { asOwner, asStaff, form } from "../helpers/session";

const png = (w = 120, h = 120, color = "#336699") => sharp({ create: { width: w, height: h, channels: 3, background: color } }).png().toBuffer();
const file = (buf: Buffer, name = "logo.png", type = "image/png") => new File([new Uint8Array(buf)], name, { type });
const code = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { return e instanceof AppError ? e.code : `ERR:${String(e).slice(0, 80)}`; } };

describe("marca del negocio (servicio)", () => {
  it("color: se guarda en minusculas, se rechaza lo invalido y la DB tambien lo impide", async () => {
    const t = await makeTenant();
    await setBrandColor(t.tenantId, "#FFAA00");
    expect((await getBrand(t.tenantId)).color).toBe("#ffaa00");
    for (const bad of ["red", "#12345", "#gggggg", "url(javascript:x)"]) expect(await code(setBrandColor(t.tenantId, bad))).toBe("invalid");
    await expect(adminSql().unsafe(`update tenants set brand_color = 'rojo' where id = $1`, [t.tenantId])).rejects.toThrow(/tenants_brand_color_hex/);
  });
  it("el texto sale por contraste: claro -> negro, oscuro -> blanco", async () => {
    const t = await makeTenant();
    await setBrandColor(t.tenantId, "#f4c430");
    expect((await getBrand(t.tenantId)).textColor).toBe("#000000");
    await setBrandColor(t.tenantId, "#102030");
    expect((await getBrand(t.tenantId)).textColor).toBe("#ffffff");
  });
  it("logo: se guarda normalizado, reemplazarlo cambia la version y quitarlo lo borra", async () => {
    const t = await makeTenant();
    expect((await getBrand(t.tenantId)).logoVersion).toBeNull();
    await saveLogo(t.tenantId, await png(1000, 500));
    const v1 = (await getBrand(t.tenantId)).logoVersion!;
    expect((await sharp((await getLogo(t.tenantId))!.png).metadata()).width).toBe(512);
    await new Promise((r) => setTimeout(r, 20));
    await saveLogo(t.tenantId, await png());
    expect((await getBrand(t.tenantId)).logoVersion!).toBeGreaterThan(v1);
    await deleteLogo(t.tenantId);
    expect(await getLogo(t.tenantId)).toBeNull();
  });
  it("un archivo invalido no deja nada guardado", async () => {
    const t = await makeTenant();
    expect(await code(saveLogo(t.tenantId, Buffer.from("no soy una imagen")))).toBe("invalid");
    expect(await getLogo(t.tenantId)).toBeNull();
  });
});

describe("saveBrandAction", () => {
  it("el dueno guarda color y logo de una vez", async () => {
    setClientIp("10.8.0.1");
    const t = await makeTenant();
    await asOwner(t);
    expect(await saveBrandAction({}, form({ color: "#f4c430", logo: file(await png()) }))).toEqual({ saved: true });
    expect(await getBrand(t.tenantId)).toMatchObject({ color: "#f4c430", textColor: "#000000" });
    expect(await getLogo(t.tenantId)).not.toBeNull();
  });
  it("sin archivo elegido solo cambia el color y conserva el logo", async () => {
    setClientIp("10.8.0.2");
    const t = await makeTenant();
    await saveLogo(t.tenantId, await png());
    await asOwner(t);
    expect(await saveBrandAction({}, form({ color: "#102030", logo: file(Buffer.alloc(0), "") }))).toEqual({ saved: true });
    expect((await getBrand(t.tenantId)).color).toBe("#102030");
    expect(await getLogo(t.tenantId)).not.toBeNull();
  });
  it("el tamano del logo: 100 por defecto, se guarda y se valida (en el servicio y en el formulario)", async () => {
    setClientIp("10.8.0.9");
    const t = await makeTenant();
    expect((await getBrand(t.tenantId)).logoScale).toBe(100);
    await setLogoScale(t.tenantId, 60);
    expect((await getBrand(t.tenantId)).logoScale).toBe(60);
    for (const bad of [39, 101, 55.5, Number.NaN]) expect(await code(setLogoScale(t.tenantId, bad))).toBe("invalid");

    await asOwner(t);
    expect(await saveBrandAction({}, form({ color: "#102030", logoScale: "75" }))).toEqual({ saved: true });
    expect((await getBrand(t.tenantId)).logoScale).toBe(75);
    expect((await saveBrandAction({}, form({ color: "#102030", logoScale: "500" }))).error).toMatch(/Tamano de logo invalido/);
    expect((await saveBrandAction({}, form({ color: "#102030", logoScale: "abc" }))).error).toMatch(/Tamano de logo invalido/);
    expect((await getBrand(t.tenantId)).logoScale).toBe(75);
    // sin el campo (otros formularios) no lo toca
    expect(await saveBrandAction({}, form({ color: "#102030" }))).toEqual({ saved: true });
    expect((await getBrand(t.tenantId)).logoScale).toBe(75);
  });
  it("archivo invalido y color invalido devuelven error sin cambiar nada", async () => {
    setClientIp("10.8.0.3");
    const t = await makeTenant();
    await asOwner(t);
    expect((await saveBrandAction({}, form({ color: "#f4c430", logo: file(Buffer.from("texto"), "logo.png") }))).error).toMatch(/No pudimos leer la imagen/);
    expect((await saveBrandAction({}, form({ color: "rojo" }))).error).toBe("Color invalido");
    expect((await getBrand(t.tenantId)).color).toBe("#000000");
  });
  it("un empleado no puede cambiar la marca; sin sesion tampoco", async () => {
    setClientIp("10.8.0.4");
    const t = await makeTenant();
    const s = await makeStaff(t.tenantId);
    await asStaff(t.tenantId, s.staffId);
    expect(await redirectOf(() => saveBrandAction({}, form({ color: "#f4c430" })))).toBe("/login");
    expect((await getBrand(t.tenantId)).color).toBe("#000000");
  });
  it("el negocio sale de la sesion: un tenantId en el formulario se ignora", async () => {
    setClientIp("10.8.0.5");
    const [a, b] = [await makeTenant(), await makeTenant()];
    await asOwner(a);
    await saveBrandAction({}, form({ color: "#aa0000", tenantId: b.tenantId }));
    expect((await getBrand(a.tenantId)).color).toBe("#aa0000");
    expect((await getBrand(b.tenantId)).color).toBe("#000000");
  });
});

describe("ruta publica del logo", () => {
  const get = (slug: string, headers: Record<string, string> = {}) => logoRoute(new Request("http://x", { headers }), { params: Promise.resolve({ tenantSlug: slug }) });

  it("sirve el logo con tipo, cache y ETag; 304 con If-None-Match", async () => {
    setClientIp("10.9.0.1");
    const t = await makeTenant();
    await saveLogo(t.tenantId, await png(200, 200, "#cc0000"));
    const res = await get(t.slug);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300, must-revalidate");
    const etag = res.headers.get("etag")!;
    const body = Buffer.from(await res.arrayBuffer());
    expect(body.equals((await getLogo(t.tenantId))!.png)).toBe(true);
    expect((await get(t.slug, { "if-none-match": etag })).status).toBe(304);
  });
  it("sin logo devuelve un cuadro del color de la marca (Google exige siempre una imagen)", async () => {
    setClientIp("10.9.0.2");
    const t = await makeTenant();
    await setBrandColor(t.tenantId, "#336699");
    const res = await get(t.slug);
    expect(res.status).toBe(200);
    const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([256, 256]);
    expect([...data.subarray(0, 3)]).toEqual([0x33, 0x66, 0x99]);
  });
  it("negocio inexistente: 404", async () => {
    setClientIp("10.9.0.3");
    expect((await get("no-existe-x")).status).toBe(404);
  });
  it("un negocio no puede servir el logo de otro", async () => {
    setClientIp("10.9.0.4");
    const [a, b] = [await makeTenant(), await makeTenant()];
    await saveLogo(a.tenantId, await png(200, 200, "#cc0000"));
    const [ra, rb] = [await get(a.slug), await get(b.slug)];
    expect(ra.headers.get("etag")).not.toBe(rb.headers.get("etag"));
  });
});

describe("programas", () => {
  it("el cliente nuevo recibe el programa ACTIVO mas reciente; uno archivado no se ofrece", async () => {
    const t = await makeTenant();
    const p1 = await createProgram(t.tenantId, { name: "Viejo", stampsRequired: 5, rewardName: "Premio", cooldownMinutes: 0 });
    await new Promise((r) => setTimeout(r, 10));
    const p2 = await createProgram(t.tenantId, { name: "Nuevo", stampsRequired: 8, rewardName: "Premio", cooldownMinutes: 0 });
    expect((await getActiveProgram(t.tenantId))!.id).toBe(p2);
    await archiveProgram(t.tenantId, p2);
    expect((await getActiveProgram(t.tenantId))!.id).toBe(p1);
    await archiveProgram(t.tenantId, p1);
    expect(await getActiveProgram(t.tenantId)).toBeNull();
    expect(await code(claimCard(t.tenantId, { name: "Ana", phone: nextPhone(), email: undefined, consent: "on" }))).toBe("no_program");
    expect((await listPrograms(t.tenantId)).map((p) => p.status)).toEqual(["archived", "archived"]);
  });
  it("las reglas se validan al crear y al leer (cooldown por defecto en programas viejos)", async () => {
    const t = await makeTenant();
    const id = await createProgram(t.tenantId, { name: "Prog", stampsRequired: 5, rewardName: "Premio", cooldownMinutes: 5 });
    await adminSql().unsafe(`update programs set rules = '{"stampsRequired":5,"rewardName":"Premio"}' where id = $1`, [id]);
    expect((await getProgram(t.tenantId, id))!.rules.cooldownMinutes).toBe(5);
    await adminSql().unsafe(`update programs set rules = '{"stampsRequired":1}' where id = $1`, [id]);
    await expect(getProgram(t.tenantId, id)).rejects.toThrow();
  });
});

describe("editar programa", () => {
  it("sin movimientos se puede cambiar todo, incluido el numero de sellos", async () => {
    const t = await makeTenantWithProgram();
    await updateProgram(t.tenantId, t.programId, { name: "P2", rewardName: "Otro premio", cooldownMinutes: 0, stampsRequired: 10 }, { requiredLocked: false });
    expect(await getProgram(t.tenantId, t.programId)).toMatchObject({ name: "P2", rules: { stampsRequired: 10, rewardName: "Otro premio", cooldownMinutes: 0 } });
  });
  it("con movimientos: cambiar los sellos se rechaza; mismo numero u omitirlo si se permite", async () => {
    const t = await makeTenantWithProgram();
    const locked = { requiredLocked: true };
    const base = { name: "Pr", rewardName: "Re", cooldownMinutes: 7 };
    expect(await code(updateProgram(t.tenantId, t.programId, { ...base, stampsRequired: 3 }, locked))).toBe("invalid");
    expect(await code(updateProgram(t.tenantId, t.programId, { ...base, stampsRequired: 5 }, locked))).toBe("ok");
    expect(await code(updateProgram(t.tenantId, t.programId, base, locked))).toBe("ok");
    expect((await getProgram(t.tenantId, t.programId))!.rules).toMatchObject({ stampsRequired: 5, cooldownMinutes: 7 });
  });
  it("la accion detecta los movimientos y bloquea aunque el formulario inyecte el campo", async () => {
    const t = await makeTenantWithProgram();
    const staff = await makeStaff(t.tenantId);
    const { cardId } = await makeCard(t.tenantId);
    await asOwner(t);
    const edit = (fields: Record<string, string>) => updateProgramAction(t.programId, {}, form({ name: "Tarjeta", rewardName: "Premio", cooldownMinutes: "5", ...fields }));

    expect(await edit({ stampsRequired: "9" })).toEqual({}); // aun sin movimientos
    expect((await getProgram(t.tenantId, t.programId))!.rules.stampsRequired).toBe(9);

    await addStamp(t.tenantId, staff.staffId, cardId, crypto.randomUUID());
    expect((await edit({ stampsRequired: "3" })).error).toMatch(/ya tiene sellos registrados/);
    expect((await getProgram(t.tenantId, t.programId))!.rules.stampsRequired).toBe(9);
    expect(await edit({ name: "Renombrada" })).toEqual({});
    expect((await getProgram(t.tenantId, t.programId))!.name).toBe("Renombrada");
  });
  it("validacion: nombres cortos, cooldown fuera de rango y id invalido", async () => {
    const t = await makeTenantWithProgram();
    await asOwner(t);
    const edit = (id: string, f: Record<string, string>) => updateProgramAction(id, {}, form({ name: "Tarjeta", rewardName: "Premio", cooldownMinutes: "5", ...f }));
    expect((await edit(t.programId, { name: "x" })).error).toBeTruthy();
    expect((await edit(t.programId, { cooldownMinutes: "5000" })).error).toBe("Maximo 1440 minutos (24 h)");
    expect((await edit("no-es-uuid", {})).error).toBe("Programa invalido");
  });
  it("un negocio no puede editar ni archivar los programas de otro, y un empleado no edita", async () => {
    const [a, b] = [await makeTenantWithProgram(), await makeTenantWithProgram()];
    await asOwner(b);
    expect((await updateProgramAction(a.programId, {}, form({ name: "HACK", rewardName: "HACK", cooldownMinutes: "0" }))).error).toBe("Programa no encontrado");
    await archiveProgramAction(a.programId);
    expect(await getProgram(a.tenantId, a.programId)).toMatchObject({ name: "Tarjeta", status: "active" });

    const s = await makeStaff(a.tenantId);
    await asStaff(a.tenantId, s.staffId);
    expect(await redirectOf(() => updateProgramAction(a.programId, {}, form({ name: "Tarjeta", rewardName: "Premio", cooldownMinutes: "5" })))).toBe("/login");
  });
  it("crear programa: cooldown por defecto 5 y solo el dueno", async () => {
    const t = await makeTenant();
    await asOwner(t);
    expect(await createProgramAction({}, form({ name: "Nueva", stampsRequired: "6", rewardName: "Premio" }))).toEqual({ id: expect.any(String) });
    const [p] = await listPrograms(t.tenantId);
    expect(p!.rules).toMatchObject({ stampsRequired: 6, cooldownMinutes: 5 });
    const s = await makeStaff(t.tenantId);
    await asStaff(t.tenantId, s.staffId);
    expect(await redirectOf(() => createProgramAction({}, form({ name: "Otra", stampsRequired: "6", rewardName: "Premio" })))).toBe("/login");
  });
});

describe("pantalla Tarjetas: programa + marca con un solo boton", () => {
  it("crear: guarda programa, color y logo, y lleva a la tarjeta nueva", async () => {
    const t = await makeTenant();
    await asOwner(t);
    const logo = file(await png());
    const url = await redirectOf(() => createCardAction({}, form({ name: "Sushi", stampsRequired: "4", rewardName: "Rollo gratis", cooldownMinutes: "5", color: "#112233", logo })));
    const [p] = await listPrograms(t.tenantId);
    expect(url).toBe(`/dashboard/cards?p=${p!.id}&creada=1`);
    expect(p).toMatchObject({ name: "Sushi", rules: { stampsRequired: 4, rewardName: "Rollo gratis" } });
    expect(await getBrand(t.tenantId)).toMatchObject({ color: "#112233", logoVersion: expect.any(Number) });
  });
  it("el logo es obligatorio: sin logo en el formulario ni guardado, no se crea ni se edita nada", async () => {
    const t = await makeTenantWithProgram();
    await asOwner(t);
    const before = (await listPrograms(t.tenantId)).length;
    const r = await createCardAction({}, form({ name: "Sushi", stampsRequired: "4", rewardName: "Premio", color: "#112233" }));
    expect(r.error).toBe("Sube tu logo para guardar la tarjeta");
    expect(await listPrograms(t.tenantId)).toHaveLength(before);
    const u = await updateCardAction(t.programId, {}, form({ name: "Nueva", rewardName: "Otro", cooldownMinutes: "0", color: "#abcdef", logo: file(Buffer.alloc(0), "") }));
    expect(u.error).toBe("Sube tu logo para guardar la tarjeta");
    expect((await getProgram(t.tenantId, t.programId))!.name).toBe("Tarjeta");
    // con un logo ya guardado alcanza con no elegir otro
    await saveLogo(t.tenantId, await png());
    expect(await updateCardAction(t.programId, {}, form({ name: "Nueva", rewardName: "Otro", cooldownMinutes: "0", color: "#abcdef", logo: file(Buffer.alloc(0), "") }))).toEqual({ saved: true });
  });
  it("editar: guarda ambas partes y devuelve saved", async () => {
    const t = await makeTenantWithProgram();
    await saveLogo(t.tenantId, await png());
    await asOwner(t);
    expect(await updateCardAction(t.programId, {}, form({ name: "Nueva", rewardName: "Otro", cooldownMinutes: "0", color: "#abcdef" }))).toEqual({ saved: true });
    expect(await getProgram(t.tenantId, t.programId)).toMatchObject({ name: "Nueva" });
    expect((await getBrand(t.tenantId)).color).toBe("#abcdef");
  });
  it("si falla el programa no se toca la marca; si falla el logo, el mensaje dice que el programa si se guardo", async () => {
    const t = await makeTenantWithProgram();
    await saveLogo(t.tenantId, await png());
    await asOwner(t);
    const before = (await getBrand(t.tenantId)).color;
    expect((await updateCardAction(t.programId, {}, form({ name: "x", rewardName: "Premio", cooldownMinutes: "5", color: "#abcdef" }))).error).toBeTruthy();
    expect((await getBrand(t.tenantId)).color).toBe(before);

    const r = await updateCardAction(t.programId, {}, form({ name: "Guardada", rewardName: "Premio", cooldownMinutes: "5", color: "#abcdef", logo: file(Buffer.from("texto"), "logo.png") }));
    expect(r.error).toMatch(/se guardaron, pero el logo o color no/);
    expect((await getProgram(t.tenantId, t.programId))!.name).toBe("Guardada");
  });
  it("crear con un logo invalido no deja la tarjeta a medias sin avisar", async () => {
    const t = await makeTenant();
    await asOwner(t);
    const r = await createCardAction({}, form({ name: "Sushi", stampsRequired: "4", rewardName: "Premio", color: "#112233", logo: file(Buffer.from("texto"), "logo.png") }));
    expect(r.error).toMatch(/Tarjeta creada, pero el logo o color no se guardo/);
    expect(await listPrograms(t.tenantId)).toHaveLength(1);
  });
  it("un empleado no puede crear ni editar", async () => {
    const t = await makeTenantWithProgram();
    const s = await makeStaff(t.tenantId);
    await asStaff(t.tenantId, s.staffId);
    expect(await redirectOf(() => createCardAction({}, form({ name: "Sushi", stampsRequired: "4", rewardName: "Premio", color: "#112233" })))).toBe("/login");
    expect(await redirectOf(() => updateCardAction(t.programId, {}, form({ name: "Hack", rewardName: "Premio", cooldownMinutes: "5", color: "#112233" })))).toBe("/login");
    expect((await getProgram(t.tenantId, t.programId))!.name).toBe("Tarjeta");
  });
});
