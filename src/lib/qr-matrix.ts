import QRCode from "qrcode";

export type QrMatrix = { size: number; path: string };

/**
 * Modulos de un QR como un solo trazo SVG (un cuadrado de 1x1 por modulo oscuro, en un lienzo de `size` x `size`).
 * Asi el QR se dibuja con modulos de tamano entero al ampliarlo (ver qrModulePx) y sin zona de silencio propia.
 */
export function qrMatrix(text: string, level: "L" | "M" = "M"): QrMatrix {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: level }).modules;
  let path = "";
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!data[y * size + x]) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < size && data[y * size + x + run]) run++;
      path += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { size, path };
}
