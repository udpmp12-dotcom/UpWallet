import { afterAll, beforeEach, vi } from "vitest";
import { cleanupTenants, closeAdmin } from "../helpers/db";
import { NotFoundSignal, RedirectSignal, ctx, resetContext } from "../helpers/request-context";

// `cache` de React solo existe en el build de servidor; aqui basta con ejecutar la funcion
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T>(fn: T) => fn }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (ctx.cookies.has(name) ? { name, value: ctx.cookies.get(name)! } : undefined),
    set: (name: string, value: string) => void ctx.cookies.set(name, value),
    delete: (name: string) => void ctx.cookies.delete(name),
  }),
  headers: async () => ctx.headers,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void ctx.afterTasks.push(fn) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
  notFound: () => {
    throw new NotFoundSignal();
  },
}));

beforeEach(() => resetContext());
afterAll(async () => {
  await cleanupTenants();
  await closeAdmin();
});
