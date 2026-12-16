// Genera docs/card-template/plantilla-codigo.html: la tarjeta de lealtad (web y pase de Apple) como un solo archivo HTML
// editable, con el CSS real de src/app/globals.css y datos de ejemplo. Sirve para redisenar la tarjeta fuera de la app.
// Uso: npx tsx scripts/build-card-template.ts
import { readFileSync, writeFileSync } from "node:fs";
import { GIFT_PATH, STAR_PATH } from "../src/lib/card-art";
import { rowSizes, tileState } from "../src/lib/card-layout";
import { qrMatrix } from "../src/lib/qr-matrix";
import { stripSvg } from "../src/lib/strip-svg";

const root = new URL("../", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root), "utf8");

// --- CSS real: solo las reglas .lc-* y .ap-* de globals.css (sin las del boton de QR ni la pantalla completa)
const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const rules: string[] = [];
for (let i = 0; i < css.length; ) {
  const open = css.indexOf("{", i);
  if (open < 0) break;
  let depth = 1;
  let j = open + 1;
  while (depth > 0 && j < css.length) {
    if (css[j] === "{") depth++;
    else if (css[j] === "}") depth--;
    j++;
  }
  const selector = css.slice(i, open).trim();
  const first = selector.split(",")[0]!.trim();
  if (/^\.(lc|ap)-/.test(first) && !/^\.lc-(qr-btn|qr-stale|full)/.test(first)) rules.push(`${selector} ${css.slice(open, j).replace(/\n\s*/g, " ").replace(/\{ /, "{ ")}`);
  i = j;
}
const logoUri = `data:image/png;base64,${readFileSync(new URL("public/default-logo.png", root)).toString("base64")}`;
const styles = rules.join("\n").replaceAll('url("/default-logo.png")', `url("${logoUri}")`);

// --- Datos de ejemplo
const N = 8;
const qr = qrMatrix("EJEMPLO-vista-previa");
const qrSvg = `<svg viewBox="0 0 ${qr.size} ${qr.size}" shapeRendering="crispEdges"><path d="${qr.path}" fill="var(--qr-ink, #1b0a14)"/></svg>`;

function webCard(visits: number): string {
  const rows = rowSizes(N);
  const cols = Math.max(...rows);
  const tile = Math.min(168, Math.floor((896 - (cols - 1) * 20) / cols));
  const icon = Math.round(tile * 0.6);
  const ready = visits >= N;
  let idx = 0;
  const grid = rows
    .map((k) => {
      const tiles = Array.from({ length: k }, () => {
        const i = idx++;
        const state = tileState(i, N, visits);
        const path = state === "lleno" ? STAR_PATH : state.startsWith("premio") ? GIFT_PATH : "";
        const ico = path ? `<svg class="lc-ico" viewBox="0 0 100 100" style="width:calc(var(--u) * ${icon});height:calc(var(--u) * ${icon})"><path d="${path}" fill="currentColor" fill-rule="evenodd"/></svg>` : "";
        return `<span class="lc-tile ${state}" style="width:calc(var(--u) * ${tile});height:calc(var(--u) * ${tile})">${ico}</span>`;
      }).join("");
      return `<div class="lc-row">${tiles}</div>`;
    })
    .join("\n          ");
  return `<div class="lc-wrap">
  <article class="lc-card demo" aria-label="Tarjeta de lealtad">
    <header class="lc-top">
      <div class="lc-logo"><span class="lc-default-logo"></span></div>
    </header>
    <h2 class="lc-headline" data-fit="height" data-max="92" data-min="56">Tu próxima recompensa</h2>
    <div class="lc-label-row"><span class="lc-label">Visitas</span><span class="lc-count">${Math.min(visits, N)} / ${N}</span></div>
    <div class="lc-grid">
          ${grid}
    </div>
    <div class="lc-divider"></div>
    <div class="lc-bottom">
      <div class="lc-left">
        <div>
          <div class="lc-client-label">Cliente</div>
          <div class="lc-client" data-fit="width" data-max="112" data-min="48">Ana</div>
        </div>
        <div class="lc-pill${ready ? " ready" : ""}">${ready ? "Premio listo para canjear" : `Te faltan ${N - visits} visitas`}</div>
      </div>
      <div class="lc-qr">${qrSvg}</div>
    </div>
    <div class="lc-footer">${N} visitas · 1 café gratis</div>
  </article>
</div>`;
}

const strip = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stripSvg(N, 3, "#ffffff"))}`;
const applePass = `<div class="ap-wrap">
  <article class="ap-pass demo" aria-label="Pase de Apple Wallet">
    <header class="ap-head">
      <span class="ap-logo ap-logo-default"></span>
      <div class="ap-field right"><span class="ap-label">VISITAS</span><span class="ap-value">3/${N}</span></div>
    </header>
    <img class="ap-strip" src="${strip}" width="1125" height="432" alt="">
    <div class="ap-fields">
      <div class="ap-field"><span class="ap-label">CLIENTE</span><span class="ap-value">Ana</span></div>
      <div class="ap-field"><span class="ap-label">PREMIO</span><span class="ap-value">1 café gratis</span></div>
    </div>
    <div class="ap-code">${qrSvg}</div>
  </article>
</div>`;

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Plantilla de la tarjeta de lealtad</title>
<!--
  PLANTILLA EDITABLE DE LA TARJETA DE LEALTAD (UpWallet)
  Generada con: npx tsx scripts/build-card-template.ts  (a partir del CSS real de la app: src/app/globals.css)

  COMO USARLA
  1. Abre este archivo en el navegador. Edita el CSS de abajo y recarga: lo que ves es lo que hace la app.
  2. TARJETA WEB (.lc-*): lienzo de 1024 x 1536 px. TODAS las medidas estan en "calc(var(--u) * N)", donde N son pixeles
     de ese lienzo (la tarjeta se escala sola a cualquier ancho). Cambia N, no pongas px sueltos.
  3. PASE DE APPLE (.ap-*): lienzo de 375 pt de ancho, mismo sistema (--u = 1 pt). El strip (las casillas) es una imagen de
     1125 x 432 px que genera el servidor; aqui se ve como referencia, no se edita en este CSS (ver docs/CARD-TEMPLATE.md).
  4. Lo que cambia por negocio y NO se disena aqui: color de marca (--brand / --bg), color del texto (--fg), logo, titular,
     pie, nombre del cliente y visitas. Son variables y textos de ejemplo.
  5. Cuando termines, mandame el archivo: yo paso los cambios a src/components/customer/stamp-card.tsx,
     apple-pass-preview.tsx y globals.css, y al pase real (modules/wallet).

  Reglas que no se pueden romper: 2 a 12 casillas (la ultima es el premio); la fila de casillas se reparte en
  ceil(N/6) filas balanceadas y centradas; el QR va con su zona clara; el texto cabe (el titular baja de 92 a 56 px, el
  nombre de 112 a 48 px: ver el script al final).
-->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,200..800&display=swap" rel="stylesheet">
<style>
/* ---- Pagina de muestra (no es parte de la tarjeta) ---- */
* { box-sizing: border-box; }
body { margin: 0; padding: 32px 20px 60px; background: #e9eaee; color: #111; font-family: system-ui, sans-serif; }
h1 { margin: 0 0 4px; font-size: 1.4rem; }
.note { margin: 0 0 28px; color: #555; max-width: 70ch; }
.board { display: flex; flex-wrap: wrap; gap: 40px; align-items: flex-start; }
.board figure { margin: 0; width: 340px; }
.board figcaption { margin: 0 0 12px; font-weight: 700; }
.board figcaption small { display: block; font-weight: 400; color: #666; }

/* ---- Variables que en la app pone cada negocio: cambialas aqui para probar otro color ---- */
.demo {
  --brand: #000000;                 /* color de marca (fondo de la tarjeta web) */
  --bg: #000000;                    /* color de marca (fondo del pase de Apple) */
  --fg: #ffffff;                    /* color del texto: blanco o negro, el que mas contraste tenga con la marca */
  --stroke: rgba(255, 255, 255, 0.6);   /* fg al 60 % */
  --halo: rgba(255, 255, 255, 0.28);    /* fg al 28 % */
  --logo-scale: 1;                  /* tamano del logo, de 0.4 a 1 */
  --font-card: "Bricolage Grotesque";   /* tipografia de la tarjeta */
}

/* ---- CSS real de la tarjeta (de src/app/globals.css) ---- */
${styles}
</style>
</head>
<body>
<h1>Plantilla de la tarjeta de lealtad</h1>
<p class="note">Web (3 de ${N} visitas y con premio listo) y pase de Apple Wallet. Datos de ejemplo; el QR no sirve para sellar.</p>
<div class="board">
  <figure><figcaption>Tarjeta web<small>3 de ${N} visitas</small></figcaption>
${webCard(3)}
  </figure>
  <figure><figcaption>Tarjeta web<small>premio listo (${N} de ${N})</small></figcaption>
${webCard(N)}
  </figure>
  <figure><figcaption>Pase de Apple Wallet<small>375 pt de ancho</small></figcaption>
${applePass}
  </figure>
</div>
<script>
/* Igual que FitText en la app: el texto baja de tamano (de 2 en 2 px del lienzo) hasta caber en su caja. */
function fit() {
  document.querySelectorAll("[data-fit]").forEach((el) => {
    const max = +el.dataset.max, min = +el.dataset.min, byHeight = el.dataset.fit === "height";
    let s = max;
    const apply = () => (el.style.fontSize = "calc(var(--u) * " + s + ")");
    const over = () => (byHeight ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1);
    apply();
    while (over() && s > min) { s -= 2; apply(); }
  });
}
fit();
document.fonts && document.fonts.ready.then(fit);
</script>
</body>
</html>
`;
writeFileSync(new URL("docs/card-template/plantilla-codigo.html", root), html);
console.log(`plantilla-codigo.html: ${(html.length / 1024).toFixed(0)} KB, ${rules.length} reglas CSS`);
