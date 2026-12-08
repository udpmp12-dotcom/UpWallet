/** Se ejecuta una vez al arrancar el servidor. La logica vive en instrumentation-node.ts (usa APIs de Node). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./instrumentation-node");
}
