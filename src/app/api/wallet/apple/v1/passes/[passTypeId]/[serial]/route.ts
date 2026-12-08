import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { applePassFile, authorizeApplePass } from "@/modules/wallet/service";

/** Apple: descarga la version actual del pase (tras un push). Soporta If-Modified-Since. */
export async function GET(req: Request, { params }: { params: Promise<{ passTypeId: string; serial: string }> }) {
  const { passTypeId, serial } = await params;
  if (!(await rateLimit(`apple-pass:${await clientIp()}`, 120, 60_000))) return new Response(null, { status: 429 });

  const auth = await authorizeApplePass(passTypeId, serial, req.headers.get("authorization"));
  if (!auth) return new Response(null, { status: 401 });

  const file = await applePassFile(auth.tenantId, auth.cardId);
  if (!file) return new Response(null, { status: 404 });

  // Las fechas HTTP no tienen milisegundos: se compara a segundos
  const ims = req.headers.get("if-modified-since");
  if (ims && Math.floor(new Date(ims).getTime() / 1000) >= Math.floor(file.lastModified.getTime() / 1000)) {
    return new Response(null, { status: 304 });
  }

  return new Response(new Uint8Array(file.buffer), {
    headers: {
      "content-type": "application/vnd.apple.pkpass",
      "last-modified": file.lastModified.toUTCString(),
      "cache-control": "no-store",
    },
  });
}
