// Auditoria de dependencias de PRODUCCION. Falla ante vulnerabilidades altas o criticas, salvo las que estan
// en la lista de excepciones de abajo: cada una lleva su justificacion y una FECHA DE CADUCIDAD, de modo que
// una excepcion nunca se vuelve permanente sin que alguien la revise.
import { spawnSync } from "node:child_process";

// Sin excepciones vigentes (la de node-forge se retiro: 1.4.4 ya corrige el aviso). Para agregar una: { id, package, expires, reason }.
const ALLOW = [];

const today = process.env.AUDIT_TODAY ?? new Date().toISOString().slice(0, 10); // AUDIT_TODAY solo para probar la caducidad
const r = spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
let report;
try {
  report = JSON.parse(r.stdout);
} catch {
  console.error("No se pudo leer la salida de `npm audit`:\n", r.stderr || r.stdout);
  process.exit(2);
}
if (report.error) {
  console.error("npm audit fallo:", report.error.summary ?? report.error);
  process.exit(2);
}

// Los avisos reales son los objetos dentro de `via` (los strings solo apuntan a otro paquete)
const advisories = new Map();
for (const v of Object.values(report.vulnerabilities ?? {})) {
  for (const via of v.via) {
    if (typeof via !== "object") continue;
    const id = via.url?.split("/").pop() ?? `source-${via.source}`;
    advisories.set(id, { id, package: via.name, severity: via.severity, title: via.title });
  }
}

let failed = false;
for (const a of [...advisories.values()].sort((x, y) => x.id.localeCompare(y.id))) {
  const blocking = a.severity === "high" || a.severity === "critical";
  const rule = ALLOW.find((x) => x.id === a.id);
  if (!blocking) {
    console.log(`info     ${a.severity.padEnd(8)} ${a.package}: ${a.title}`);
  } else if (rule && today <= rule.expires) {
    console.log(`PERMITIDA ${a.severity.padEnd(7)} ${a.package}: ${a.title}\n          ${a.id} · vence ${rule.expires}\n          ${rule.reason}`);
  } else if (rule) {
    console.error(`CADUCADA  ${a.severity.padEnd(7)} ${a.package}: ${a.title}\n          ${a.id} · la excepcion vencio el ${rule.expires}: hay que revisarla`);
    failed = true;
  } else {
    console.error(`FALLA     ${a.severity.padEnd(7)} ${a.package}: ${a.title}\n          https://github.com/advisories/${a.id}`);
    failed = true;
  }
}
console.log(failed ? "\nAuditoria: FALLO" : `\nAuditoria: OK (${advisories.size} avisos, ninguno bloqueante sin justificar)`);
process.exit(failed ? 1 : 0);
