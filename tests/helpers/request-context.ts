/** Estado de la "peticion" simulada que usan los mocks de next/headers, next/server y next/navigation. */
export const ctx = {
  cookies: new Map<string, string>(),
  headers: new Headers(),
  afterTasks: [] as (() => unknown)[],
};

export function resetContext() {
  ctx.cookies.clear();
  ctx.headers = new Headers();
  ctx.afterTasks = [];
}

/** Cada prueba usa su IP para no compartir el limitador de frecuencia (que vive en memoria). */
export function setClientIp(ip: string) {
  ctx.headers.set("x-forwarded-for", ip);
}

/** Ejecuta lo que la app programo con after() (actualizar pases, etc.). */
export async function flushAfter() {
  const tasks = ctx.afterTasks.splice(0);
  await Promise.all(tasks.map((t) => t()));
}

export class RedirectSignal extends Error {
  constructor(public readonly url: string) {
    super(`NEXT_REDIRECT:${url}`);
  }
}
export class NotFoundSignal extends Error {
  constructor() {
    super("NEXT_NOT_FOUND");
  }
}

/** Ejecuta una accion/pagina y devuelve a donde redirigio (o null). */
export async function redirectOf(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (e) {
    if (e instanceof RedirectSignal) return e.url;
    throw e;
  }
}
