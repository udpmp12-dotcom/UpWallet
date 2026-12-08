import { qrMatrix } from "@/lib/qr-matrix";
import { QrSymbol } from "./qr-symbol";

// QR de ejemplo para las vistas previas (no es de ningun cliente ni sirve para sellar)
const SAMPLE = qrMatrix("EJEMPLO-vista-previa");

export function SampleQr() {
  return <QrSymbol matrix={SAMPLE} />;
}
