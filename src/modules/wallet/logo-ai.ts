import "server-only";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { LogoBox } from "./logo-adapt";

/** El modelo solo SE LEE el logo y dice donde esta cada pieza; el recorte lo hacemos nosotros con los pixeles originales. */
export type LogoPlan = { parts: LogoBox[]; note: string };

export const logoAiAvailable = () => Boolean(env.OPENAI_API_KEY);

const PROMPT = `Eres un asistente de diseno. Recibes el logo de un negocio. Se va a mostrar en una caja HORIZONTAL de 160 x 50 (proporcion 3.2 a 1) sobre un fondo de color.
Identifica las piezas del logo: simbolo/icono, nombre de la marca (texto grande) y frases pequenas (eslogan, direccion, "since 1990").
Devuelve las piezas que deben conservarse, EN ORDEN DE IZQUIERDA A DERECHA tal como se pegaran en una sola fila: normalmente simbolo y nombre.
Descarta las frases pequenas que no se leeran a ese tamano. Si el logo ya es una sola pieza (solo simbolo, o ya horizontal), devuelve una sola pieza que abarque todo el dibujo.
Cada pieza es un rectangulo en fracciones de la imagen (0 a 1): x, y = esquina superior izquierda; w, h = ancho y alto. Deja un margen pequeno alrededor, sin cortar nada del dibujo.
En "note" explica en una frase corta, en espanol y sin tecnicismos, que hiciste (ej. "Pusimos el simbolo junto al nombre y quitamos la frase pequena").`;

const SCHEMA = {
  name: "logo_plan",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["parts", "note"],
    properties: {
      note: { type: "string" },
      parts: {
        type: "array",
        minItems: 1,
        maxItems: 4,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["x", "y", "w", "h"],
          properties: { x: { type: "number" }, y: { type: "number" }, w: { type: "number" }, h: { type: "number" } },
        },
      },
    },
  },
};

const inUnit = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;

/** Valida la respuesta del modelo: nunca se confia en ella (cajas fuera de rango, cantidades absurdas, texto largo). */
export function parsePlan(raw: unknown): LogoPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const { parts, note } = raw as { parts?: unknown; note?: unknown };
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 4) return null;
  const out: LogoBox[] = [];
  for (const p of parts) {
    const b = p as Partial<LogoBox>;
    if (!inUnit(b.x) || !inUnit(b.y) || !inUnit(b.w) || !inUnit(b.h) || b.w < 0.02 || b.h < 0.02) return null;
    out.push({ x: b.x, y: b.y, w: Math.min(b.w, 1 - b.x), h: Math.min(b.h, 1 - b.y) });
  }
  return { parts: out, note: typeof note === "string" ? note.slice(0, 200) : "" };
}

/** Pide al modelo de OpenAI el plan de acomodo. Devuelve null si no hay llave, falla o la respuesta no es valida. */
export async function planLogo(png: Buffer): Promise<LogoPlan | null> {
  if (!env.OPENAI_API_KEY) return null;
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.OPENAI_LOGO_MODEL,
        messages: [
          { role: "system", content: PROMPT },
          { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/png;base64,${png.toString("base64")}`, detail: "high" } }] },
        ],
        response_format: { type: "json_schema", json_schema: SCHEMA },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      logger.warn("logo-ai: OpenAI respondio con error", { status: res.status });
      return null;
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content;
    return content ? parsePlan(JSON.parse(content)) : null;
  } catch (e) {
    logger.warn("logo-ai: fallo la consulta", { error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}
