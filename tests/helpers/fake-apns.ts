import { readFileSync } from "node:fs";
import { createSecureServer, type Http2Session, type ServerHttp2Stream } from "node:http2";
import { join } from "node:path";

export type ApnsRequest = { method: string; path: string; topic: string | null; body: string; clientCN: string | null };

/** Servidor APNs falso: registra lo que llega (incluido el certificado de cliente) y responde 410 a tokens que empiezan con "dead". */
export async function startFakeApns() {
  const dir = process.env.TEST_TMP_DIR!;
  const port = Number(process.env.APPLE_APNS_HOST!.split(":")[1]);
  const requests: ApnsRequest[] = [];
  const server = createSecureServer({
    key: readFileSync(join(dir, "apns-key.pem")),
    cert: readFileSync(join(dir, "apns-cert.pem")),
    requestCert: true,
    rejectUnauthorized: false,
  });
  const sessions = new Set<Http2Session>();
  server.on("session", (s) => {
    sessions.add(s);
    s.on("close", () => sessions.delete(s));
  });
  server.on("stream", (stream: ServerHttp2Stream, headers) => {
    const cert = (stream.session?.socket as unknown as { getPeerCertificate(): { subject?: { CN?: string } } }).getPeerCertificate();
    let body = "";
    stream.on("data", (c) => (body += c));
    stream.on("end", () => {
      const path = String(headers[":path"]);
      requests.push({ method: String(headers[":method"]), path, topic: (headers["apns-topic"] as string) ?? null, body, clientCN: cert?.subject?.CN ?? null });
      stream.respond({ ":status": path.split("/").pop()!.startsWith("dead") ? 410 : 200 });
      stream.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        sessions.forEach((s) => s.destroy());
        server.close(() => resolve());
      }),
  };
}
