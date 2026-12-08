// Modulo puro (sin framework): color de marca y contraste.
export const DEFAULT_BRAND_COLOR = "#000000";
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb {
  if (!HEX_COLOR.test(hex)) throw new Error("Color invalido");
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

/** Luminancia relativa segun WCAG 2.x. */
function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Texto blanco o negro, el que mas contraste tenga con el fondo. Para cualquier fondo el mejor de los dos
 * alcanza al menos ~4.6:1 (AA), asi el dueno elige un color y nunca queda texto ilegible.
 */
export function textColorFor(bgHex: string): "#ffffff" | "#000000" {
  const bg = parseHex(bgHex);
  return contrastRatio(bg, [255, 255, 255]) >= contrastRatio(bg, [0, 0, 0]) ? "#ffffff" : "#000000";
}

export const toRgbString = (hex: string) => `rgb(${parseHex(hex).join(", ")})`;

/**
 * Tamano del logo: % del maximo que cabe. 100 es el tope porque el logo de Apple Wallet no puede pasar de 160 x 50 pt
 * (Wallet lo reduce si se pasa) y el de la tarjeta web ya llena su cuadro. Por debajo de 40 % queda ilegible.
 */
export const LOGO_SCALE_MIN = 40;
export const LOGO_SCALE_MAX = 100;
export const isLogoScale = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= LOGO_SCALE_MIN && (v as number) <= LOGO_SCALE_MAX;

export type Brand = { color: string; textColor: "#ffffff" | "#000000"; logoVersion: number | null; logoScale: number };

export const brandFrom = (color: string, logoUpdatedAt: Date | null, logoScale: number = LOGO_SCALE_MAX): Brand => ({
  color,
  textColor: textColorFor(color),
  logoVersion: logoUpdatedAt ? logoUpdatedAt.getTime() : null,
  logoScale,
});
