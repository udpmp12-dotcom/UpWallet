/** Logo de UpWallet (public/upwallet.svg, recortado al dibujo). El ancho sale solo de la proporcion 1234:326. */
export function UpWalletLogo({ height = 28 }: { height?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/upwallet.svg" alt="UpWallet" height={height} width={Math.round((height * 1234) / 326)} className="upwallet-logo" />
  );
}
