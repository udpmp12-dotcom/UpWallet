import { generateKeyPairSync } from "node:crypto";
import forge from "node-forge";

// Credenciales de prueba generadas al vuelo: ningun secreto ni certificado real vive en el repo.

const rsa = () => generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });

type Issued = { certPem: string; keyPem: string };

function issue(opts: { cn: string; ou?: string; issuer?: Issued; san?: string[] }): Issued {
  const { publicKey, privateKey } = rsa();
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(publicKey);
  cert.serialNumber = String(Math.floor(Math.random() * 1e9) + 1);
  cert.validity.notBefore = new Date(Date.now() - 3600_000);
  cert.validity.notAfter = new Date(Date.now() + 30 * 86400_000);
  const subject = [{ name: "commonName", value: opts.cn }, ...(opts.ou ? [{ name: "organizationalUnitName", value: opts.ou }] : [])];
  cert.setSubject(subject);
  const signerKey = forge.pki.privateKeyFromPem(opts.issuer?.keyPem ?? privateKey);
  cert.setIssuer(opts.issuer ? forge.pki.certificateFromPem(opts.issuer.certPem).subject.attributes : subject);
  if (opts.san) cert.setExtensions([{ name: "subjectAltName", altNames: opts.san.map((d) => ({ type: 2, value: d })) }]);
  cert.sign(signerKey, forge.md.sha256.create());
  return { certPem: forge.pki.certificateToPem(cert), keyPem: privateKey };
}

/** CA que hace de WWDR de Apple + certificado de firma de pases (Pass Type ID) falsos. */
export function makeAppleCerts() {
  const wwdr = issue({ cn: "Test WWDR CA" });
  const signer = issue({ cn: "Pass Type ID: pass.test.loyalty", ou: "TESTTEAM01", issuer: wwdr });
  return { wwdr: wwdr.certPem, signerCert: signer.certPem, signerKey: signer.keyPem };
}

/** Llave RSA de una cuenta de servicio de Google falsa. */
export function makeGoogleKey() {
  const { publicKey, privateKey } = rsa();
  return { publicKey, privateKey };
}

/** Certificado TLS para un servidor local (APNs falso). */
export function makeTlsCert() {
  const c = issue({ cn: "localhost", san: ["localhost"] });
  return { cert: c.certPem, key: c.keyPem };
}
