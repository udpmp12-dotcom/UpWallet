type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

function log(level: Level, msg: string, fields: Fields = {}) {
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), ...fields });
  (level === "error" ? console.error : console.log)(line);
}

// Pasar tenantId y requestId en fields cuando existan. Nunca loguear PII ni secretos.
export const logger = {
  debug: (msg: string, fields?: Fields) => log("debug", msg, fields),
  info: (msg: string, fields?: Fields) => log("info", msg, fields),
  warn: (msg: string, fields?: Fields) => log("warn", msg, fields),
  error: (msg: string, fields?: Fields) => log("error", msg, fields),
};
