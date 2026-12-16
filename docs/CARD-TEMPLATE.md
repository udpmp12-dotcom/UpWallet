# Plantilla de tarjeta UpWallet (alcance v1: Apple Wallet)

Estado: **implementada en la app** (tarjeta web, strip y pase de Apple). Documento **v4**: describe lo que hay construido, que sale de los SVG y del HTML del diseño (`docs/card-template/`). **Falta probar el pase en un iPhone real** (ver 7d).

Convención de palabras: en este documento "sello" es un término interno. **Todo lo que ve el cliente dice "visitas"** (etiqueta de la web, campo del pase de Apple, aviso de pantalla de bloqueo, etiqueta de Google en v2).

## 0. Alcance v1

| Decisión | Valor |
|----------|-------|
| Plataformas v1 | **Apple Wallet** + tarjeta web. Google Wallet pasa a v2 (sección 6) |
| Plantilla | **Una sola para todos los negocios** |
| Cambia por negocio | Color de marca, logo/insignia, titular y pie. Nada más |
| Cambia por cliente (dinámico) | Nombre, visitas actuales, QR |
| Casillas por programa (N) | **2 a 12**. N = número de casillas = visitas requeridas; **la última casilla es el premio**. Hasta 12: cuadrícula de **6 columnas máx. × 2 filas** |
| Programas anteriores con más de 12 | Se siguen leyendo y funcionando: la web muestra una **barra de progreso** y el pase no lleva strip. Al editarlos hay que elegir 12 o menos |

### Por qué el orden de prioridad es Apple Wallet, web, Google

El cliente **vive en Wallet**: la tarjeta guardada en su teléfono se abre desde la pantalla de bloqueo, aparece por ubicación y se actualiza sola. La web es la puerta de entrada (alta, enlace de rescate, vista previa del dueno), no el uso diario. Por eso se diseña primero lo más restringido (el strip de Apple) y la web se adapta a ese lenguaje visual.

| Prioridad | Superficie | Libertad de diseño | Se dibuja como |
|-----------|-----------|--------------------|----------------|
| 1 | **Apple Wallet** | Baja: color, logo, un strip y campos de texto del sistema | Strip generado por el servidor (SVG a PNG con sharp) |
| 2 | **Tarjeta web** | Total | HTML/CSS escalado con `cqw` (un solo componente) |
| 3 | Google Wallet (v2) | Baja | Ver sección 6 |

### Decisiones aprobadas sobre el diseño recibido

| Tema | Decisión |
|------|----------|
| Tipografía | **Plus Jakarta Sans** para todo (más moderna y más gruesa que la Bricolage Grotesque original), en lugar de Fraunces + Inter |
| Casillas | **Circulares**: web de 132 a 168 px segun N, strip de 137 px |
| Zona inferior | Nombre y pastilla a la izquierda, **QR a la derecha** (400 x 400) |
| Tamaños | Titular hasta 92 px, nombre hasta 112 px, logo 190 px, cifras 48 px |
| Textos de 34 px | Subidos a **36 px** (regla de texto mínimo) |
| Nombres largos | Bajan de tamaño hasta 48 px y después se cortan con "…" |
| Color del texto | Blanco o negro segun contraste (ya existente). La plantilla de ejemplo usaba crema/oscuro: no se adopta |

---

## 1. Tokens

La tarjeta web y el strip leen los **mismos valores**: el color de marca y los textos del negocio.

| Token | Tipo | Quién lo define | Dónde vive en el código |
|-------|------|-----------------|-------------------------|
| `brand` | color | Negocio. **Es también el `backgroundColor` del pase** | `tenants.brand_color` |
| `fg` | color | Automático: blanco o negro por contraste | `brand.textColor` |
| contorno de casilla vacía | color | `fg` al 60 % | `--stroke` (web), strip |
| aro del premio disponible | color | `fg` al 28 % | `--halo` (web), strip |
| icono de casilla llena | color | Web: `brand`. Strip: **recorte transparente** | |
| fondo y tinta del QR | color | Fijos: crema `#FFF6E8` y `#1B0A14` | `.lc-card` |
| `logo` | imagen | Negocio (PNG/JPG/WebP ya subido). Sin logo: **logo por defecto** (flecha de UpWallet, del color del texto) | `tenant_logos`, `public/default-logo.png` |
| `headline` | texto | Negocio. **Máx. 40 caracteres, 2 líneas** | `programs.rules.headline` |
| `footer` | texto | Negocio. **Máx. 40 caracteres, 1 línea**. `{n}` = visitas necesarias | `programs.rules.footer` |
| textos fijos | texto | Plantilla: `Visitas`, `Cliente`, `Sube el brillo`, pastilla | `CARD_TEXT` en `src/lib/card-layout.ts` |
| tipografía | fuente | Plus Jakarta Sans 700 (titular, nombre, cifras, pastilla, etiquetas y pie) | `src/components/customer/card-font.ts` |

Sin titular propio se usa "Tu próxima recompensa"; sin pie propio, "{n} visitas · premio" (`src/modules/programs/copy.ts`).

Notas:
- Con un solo color de marca, todo lo demas se deriva. Un segundo color de acento seria un token mas.
- El strip **no lleva texto**: solo formas e iconos. Así no depende de fuentes del servidor.
- La fuente es solo para la web. En el pase de Apple se usa la tipografía del sistema.
- La fuente se carga con `next/font/google`: Next la descarga **al compilar** y la sirve desde nuestro dominio. **Compilar requiere red** (en Docker o CI).

---

## 2. Apple Wallet (prioridad 1)

### 2.1 Imágenes de un pase `storeCard`

| Archivo | Puntos (pt) | @1x | @2x | @3x | Transparencia |
|---------|-------------|-----|-----|-----|---------------|
| `icon` | 29 x 29 | 29x29 | 58x58 | 87x87 | **NO** puede llevarla: va opaco sobre el color de marca (verificado en las pruebas) |
| `logo` | hasta 160 x 50 | 160x50 | 320x100 | 480x150 | Sí (se conserva) |

El dueño puede achicar el logo (40 a 100 % de esa caja, `tenants.logo_scale`): el pase lleva la imagen ya reducida, p. ej. al 50 % un logo ancho sale de 80x25 / 160x50 / 240x75. 100 % es el máximo; Apple no admite más grande.
| `strip` | **375 x 194** | 375x194 | 750x388 | **1125x582** | **Si, obligatoria**: PNG RGBA solo con casillas e iconos |

Los puntos salen de la documentación oficial de Apple (7c). Los píxeles @2x y @3x son multiplicar por 2 y por 3.

### 2.2 Estructura del pase

El strip va **detras de los campos primarios**, así que el pase **no usa primarios**:

| Zona | Uso |
|------|-----|
| Encabezado (`headerFields`) | **`VISITAS  7/12`** |
| Logo | Logo del negocio o el logo por defecto. Sin `logoText`: el nombre no se muestra en texto |
| Strip | Cuadrícula de casillas (2.3) |
| Primarios | **No se usan** |
| Secundarios | `CLIENTE` |
| Auxiliares | `PREMIO` (`¡PREMIO DISPONIBLE!` cuando ya lo gano) |
| Barcode | QR del sistema (ver 7b) |
| `backgroundColor` | **`brand`**: el strip transparente hereda este color |
| Aviso de pantalla de bloqueo | `Tus visitas ahora son %@` |

### 2.3 Strip con cuadrícula (1125 x 582 @3x)

> **v4.3 (experimento):** el strip pasa de 432 a 582 px de alto (194 pt) para llenar el hueco entre los campos y el QR; el máximo de casilla con 2 filas sube de 171 a 210 px. Apple documenta 375 × 144 pt para este tipo de pase, así que **hay que comprobar en un iPhone real** que no recorte ni reescale el strip; si lo hace, volver a 432 (`STRIP_H` y `MAX_TWO_ROWS` en `src/lib/strip-svg.ts`).
>
> **v4.2:** el strip pasa de 369 a 432 px de alto y las casillas se agrandan según el reparto (141 a 220 px, `stampSize()` en `src/lib/strip-svg.ts`), con separación de 18 y márgenes de 36; la zona segura lateral sigue en 84. Las tablas siguientes describen la versión anterior (137 px, separación 15) y quedan como referencia del reparto por filas. **Pendiente de probar en un iPhone real.**

Se dibuja a 1125 x 369 y se reduce para @2x y @1x. **PNG con fondo transparente**: lo que no es casilla muestra el color del pase. Código: `src/modules/wallet/strip.ts`.

| Parametro | Valor |
|-----------|-------|
| Diametro de casilla | **137** |
| Separacion horizontal y vertical | 15 |
| Margen vertical | 40 arriba y 40 abajo |
| Zona segura lateral | **84** a cada lado (ver abajo) |
| Aro del premio disponible | +8 px alrededor de la casilla (queda dentro del alto: la fila 2 termina en 337 de 369) |
| Contorno de casilla vacia | 5 |

**Por qué 84 px de zona segura:** si Apple escala el strip de 375x123 a 375x144 pt (duda de 7c), el factor es 144/123 = 1,17 y se recortan los lados ≈ **82 px por lado** en @3x. Con la fila de 6 casillas empezando en x = 114, **nada se recorta** (114 > 84).

| Elemento | Valor |
|----------|-------|
| Ancho de una fila de *k* casillas | k x 137 + (k-1) x 15 (siempre impar, y 1125 también: x inicial entero) |
| Fila de 6 | x = 114 a 1011 (897 de ancho) |
| 2 filas | y = 40 a 177 y y = 192 a 329 (369 - 329 = 40) |
| 1 fila (N <= 6) | centrada: y = 116 a 253 |

### 2.4 Reparto de casillas por fila (balanceado)

Regla: **filas = ceil(N/6)**; **por fila = ceil(N/filas)**; la última fila lleva el resto. **Cada fila se centra.** Una sola funcion para la web y el strip: `rowSizes` en `src/lib/card-layout.ts`.

| N (casillas) | Filas | Reparto |
|--------------|-------|---------|
| 2, 3, 4, 5, 6 | 1 | N |
| 7 | 2 | 4 + 3 |
| 8 | 2 | 4 + 4 |
| 9 | 2 | 5 + 4 |
| 10 | 2 | 5 + 5 |
| 11 | 2 | 6 + 5 |
| 12 | 2 | 6 + 6 |

Posición horizontal de una fila centrada con *k* casillas, en el strip (137 + 15):

| k | Ancho de fila | x inicial a final |
|---|---------------|-------------------|
| 1 | 137 | 494 a 631 |
| 2 | 289 | 418 a 707 |
| 3 | 441 | 342 a 783 |
| 4 | 593 | 266 a 859 |
| 5 | 745 | 190 a 935 |
| 6 | 897 | 114 a 1011 |

### 2.5 Estados de casilla

| Estado | Casilla | Icono |
|--------|---------|-------|
| **lleno** (visita registrada) | Disco relleno con `fg` | Sello, **recorte transparente** en el strip (en la web, color `brand`) |
| **vacio** (pendiente) | Solo contorno `fg` al 60 % | Ninguno |
| **premio-pendiente** (última casilla, visitas < N) | Contorno `fg` al 60 % | Regalo en `fg` |
| **premio-disponible** (visitas >= N) | Disco relleno + aro `fg` al 28 % | Regalo, recorte transparente en el strip (en la web, `brand`) |

La última casilla es siempre el premio: con N casillas hay N-1 de visita y la última de premio.

---

## 3. Tarjeta web (prioridad 2)

**Lienzo 1024 x 1536 px** (2:3), esquinas de 50 px. Se dibuja una sola vez en CSS y escala al ancho disponible con `cqw` (1 px del lienzo = `--u`); en la página del cliente mide hasta 440 px de ancho. **Texto mínimo: 36 px en el lienzo** (≈ 13 px en un celular de 380 px). Código: `src/components/customer/stamp-card.tsx` y la sección `.lc-*` de `globals.css`.

### 3.1 Posición vertical de cada elemento (medida en el navegador)

| # | Elemento | x | y | Ancho x alto | Fin (y) | Hueco anterior |
|---|----------|---|---|--------------|---------|----------------|
| 1 | Logo / insignia (sin texto a su lado) | 64 | 64 | 190 x 190 | 254 | 64 (margen) |
| 2 | Titular | 64 | 284 | 896 x **188** (2 líneas siempre) | 472 | 30 |
| 3 | `VISITAS` / `7 / 12` | 64 | 510 | 896 x 44 | 554 | 38 |
| 4 | Área de cuadrícula | 64 | 572 | 896 x 356 | 928 | 18 |
| 5 | Línea divisoria | 64 | 970 | 896 x 2 | 972 | 42 |
| 6 | Zona inferior | 64 | 1004 | 896 x 400 | 1404 | 32 |
| 7 | Pie | 64 | 1428 | 896 x 44 | 1472 | 24 |
| — | Margen inferior | | | | **1536** | 64 |

Suma comprobada: 64 + 190 + 30 + 188 + 38 + 44 + 18 + 356 + 42 + 2 + 32 + 400 + 24 + 44 + 64 = **1536**.

Zona inferior (y 1004 a 1404): columna izquierda de **464** de ancho (nombre arriba, pastilla abajo), separacion de 32 y **caja del QR de 400 x 400** en x = 560 a 960.

### 3.2 Casillas

Ancho útil 896. Diametro de casilla = min(168, floor((896 - (columnas - 1) x 20) / columnas)), separacion de 20:

| Columnas de la fila más ancha | Casilla | Aplica a |
|-------------------------------|---------|----------|
| 1 a 4 | 168 | N de 2 a 4, y de 7 a 8 |
| 5 | 163 | N de 5, 9 y 10 |
| 6 | 132 | N de 6, 11 y 12 |

Dos filas de 168 + separacion de 20 = 356 = alto del area. Las filas se centran. El icono mide el 60 % de la casilla.

### 3.3 Reglas por elemento

| Elemento | Regla |
|----------|-------|
| Titular | Debajo del logo, en una caja de **896 x 188**. Bricolage 800, **92 px** como máximo, baja de 2 en 2 hasta **56 px** si no cabe en 2 líneas (`FitText`). Máximo 40 caracteres. Si ni a 56 px cabe, la caja lo corta |
| Nombre del cliente | 112 px como máximo, baja hasta **48 px** y después se corta con "…" (1 línea, mayusculas) |
| Pastilla | 36 px, 700. `Te faltan N visitas` / `Te falta 1 visita` / **`Premio listo para canjear`** (lleno de relleno `fg`) |
| Etiquetas y pie | 36 px, 1 línea. El pie se corta con "…" |
| Caja del QR | 400 x 400, radio 28, fondo crema. Símbolo de **315 px** (78,75 %). Al tocarla se abre a pantalla completa |
| Logo | Imagen del negocio (`object-fit: contain`) o, sin logo, el **logo por defecto** (`public/default-logo.png`, una silueta que se tiñe del color del texto con CSS `mask`; sin nombre) |
| Sin cuadrícula (N > 12, programas anteriores) | Barra de progreso en lugar de casillas |

Para accesibilidad el nombre del negocio va como texto oculto (un `h1` en la página del cliente), porque la tarjeta no lo escribe.

### 3.4 Comprobación de anchos (medido con Bricolage Grotesque; Plus Jakarta Sans es algo más ancha, la pastilla `Premio listo para canjear` cabe en la tarjeta de 360 px con ~3 px de holgura)

Medidas en el navegador, con la fuente real y los textos de la plantilla:

| Elemento | Medida | Disponible | Cabe |
|----------|--------|------------|------|
| Pastilla `Premio listo para canjear` (36 px, 700, espaciado -0,015 em) | ≈ 413 px | 464 - 2 x 16 - 2 x 3 = 426 | Sí, con 13 px de holgura. Con 22 px de relleno **no cabía** |
| Titular `Su próximo café, gratis.` (24 car.) | 1 línea a 90 px | 2 líneas de 896 | Sí |
| Titular de 37 a 39 car. normales | 2 líneas a 88 px | | Sí |
| Titular de 38 car. **en mayúsculas** | 2 líneas a 74 px | | Sí |
| Titular de 40 car. de letras anchas (`mmm`, `www`) | 2 líneas a 60 px | | Sí |
| Titular de 61 car. | 2 líneas a 66 px | | Sí (el formulario limita a 40) |
| Nombre `Raul` / `Maria Guadalupe` | 112 px / 52 px | 464 | Sí |
| Nombre de 31 car. | 48 px, cortado con "…" | 464 | Se corta |
| Pie de 39 car. | cabe | 896 | Sí |
| Pie de 40 car. de letras anchas | 1112 px | 896 | Se corta |

Bricolage es más angosta que Fraunces, así que el titular de 92 px sigue cabiendo con textos reales.

### 3.5 QR a pantalla completa

Reglas (`qrModulePx` en `src/lib/card-layout.ts`, componente `qr-fullscreen.tsx`):
- Fondo **claro** en toda la pantalla, QR oscuro, módulos de **tamaño entero**.
- Módulo *m* = el mayor entero con símbolo **<= 90 % del ancho** y **>= 3 módulos** de margen por lado.
- Aviso **"Sube el brillo"** arriba y "Toca para cerrar" abajo; un toque en cualquier parte (o Escape) lo cierra.
- Se dibuja en un portal sobre `body` (la tarjeta tiene contencion de layout y un elemento fijo no cubriria la pantalla).

**Por qué se amplia:** en el lienzo de 1024 el símbolo mide ≈ 315 px; en un celular de ≈ 380 px son ≈ **117 px (≈ 1,8 cm)**, demasiado poco para un escaner.

Resultado por ancho de pantalla (n = módulos del QR; el rotativo de la web tiene 49 con nivel M):

| Ancho | n = 41 | n = 45 | n = 49 |
|-------|--------|--------|--------|
| 360 | m 7 → 287 px, **79,7 %**, margen 5,2 mod. | m 7 → 315 px, 87,5 %, 3,2 | m 6 → 294 px, 81,7 %, 5,5 |
| 375 | m 7 → 287 px, **76,5 %**, 6,3 | m 7 → 315 px, 84,0 %, 4,3 | m 6 → 294 px, **78,4 %**, 6,8 |
| 390 | m 8 → 328 px, 84,1 %, 3,9 | m 7 → 315 px, 80,8 %, 5,4 | m 7 → 343 px, 87,9 %, 3,4 |
| 412 | m 8 → 328 px, **79,6 %**, 5,2 | m 8 → 360 px, 87,4 %, 3,2 | m 7 → 343 px, 83,3 %, 4,9 |
| 430 | m 9 → 369 px, 85,8 %, 3,4 | m 8 → 360 px, 83,7 %, 4,4 | m 7 → 343 px, **79,8 %**, 6,2 |

- 10 de 15 combinaciones cumplen >= 80 %; las otras 5 quedan entre 76,5 % y 79,8 %. Pedir a la vez >= 80 % y margen >= 4 módulos solo se puede en 5 de 15, por eso el 80 % es una **meta**, no una garantia.
- Verificado en el navegador a 390 px con el QR real de la tarjeta: 343 px (87,9 %), igual que la tabla.
- **Falta probarlo con el escaner real** en un celular.

---

## 4. Arte y como cambiarlo

| Archivo | Qué es |
|---------|--------|
| `docs/card-template/insignia.svg`, `sello-lleno.svg`, `premio.svg` | Iconos (un solo color, trazos convertidos a contornos), sin metadatos |
| `docs/card-template/strip.svg` | Strip de referencia con las 4 piezas de casilla |
| `docs/card-template/tarjeta.html` | Prototipo HTML del diseño recibido (referencia; la tarjeta real es `stamp-card.tsx`) |
| `src/lib/card-art.ts` | **Generado** a partir de los SVG: trazos de los iconos y las 4 piezas del strip |

Para cambiar el arte: reemplazar los SVG de `docs/card-template/` y ejecutar `npm run card-art`. Los SVG traian un bloque de metadatos C2PA (≈ 8 KB cada uno) que no se usa y se quito.

Para publicar un diseño nuevo a los pases que los clientes ya guardaron: una migración de datos `UPDATE programs SET updated_at = now()` (ver 7a).

---

## 5. Que se implementó

| Pieza | Archivos |
|-------|----------|
| Reparto de casillas, estados, textos fijos y módulo del QR (puro) | `src/lib/card-layout.ts` |
| Arte (generado) | `src/lib/card-art.ts`, `scripts/build-card-art.mjs` |
| Strip (SVG a PNG, 3 resoluciones, transparente) | `src/modules/wallet/strip.ts`, `images.ts` |
| Pase: sin primarios, `VISITAS`, premio en auxiliares, strip, aviso `Tus visitas ahora son %@` | `src/modules/wallet/apple.ts` |
| Tarjeta web con cqw, titular y nombre ajustables | `stamp-card.tsx`, `fit-text.tsx`, `card-font.ts`, `.lc-*` en `globals.css` |
| QR dentro de la tarjeta y a pantalla completa | `live-qr.tsx`, `qr-fullscreen.tsx`, `qr-symbol.tsx`, `src/lib/qr-matrix.ts` |
| Programas: 2 a 12 visitas, titular y pie (en `rules`, sin cambiar la tabla) | `validators.ts`, `service.ts`, `copy.ts`, `card-designer.tsx` |
| Pases actualizables al cambiar el diseño | migración `0012_card_design.sql`, `wallet/service.ts` |
| "Visitas" en lo que ve el cliente | pase, tarjeta web, página de alta, etiqueta de Google |

Pruebas nuevas: reparto y estados, QR a pantalla completa, strip (tamaños, transparencia, zona segura con todas las N, centrado), pase (campos, strip, icono opaco, más de 12 casillas), validadores, textos, y la actualización de pases por cambios de diseño.

---

## 6. Después (v2): Google Wallet

Sin trabajo por ahora.

| Imagen | Tamaño | Notas |
|--------|--------|-------|
| `programLogo` | 660 x 660 | Se muestra recortado en circulo: dejar ≈ 15 % de margen |
| `heroImage` | 1032 x 336 (≈ 3:1) | Mismo enfoque que el strip: cuadrícula dentro de la imagen, con margen de seguridad |

Requiere cuenta de emisor de Google, revisión de la clase por Google y URLs públicas https para las imagenes. La etiqueta visible del pase ya dice **"Visitas"**.

---

## 7. Verificaciones técnicas

### 7a. Actualización del pase cuando cambian las visitas o el diseño

| Pieza | Estado |
|-------|--------|
| `webServiceURL` + `authenticationToken` dentro del pase | Hecho |
| Registro y baja de dispositivos, lista de pases cambiados, descarga | Hecho; el `.pkpass` se reconstruye en cada descarga (strip incluido) |
| Push a APNs tras sellar o canjear, limpieza de dispositivos con 410 | Hecho |
| **Un cambio de diseño llega a los pases ya guardados** | **Hecho** (antes faltaba) |

El problema que habia: `auth_wallet_updates` y la descarga solo miraban la fecha del último movimiento. Un cambio de logo, color, titular o pie no la movia: el iPhone preguntaba, recibia "sin cambios" y no descargaba el pase nuevo, aunque ya se mandaba el push. Ahora (migración `0012`):

| Cambio | Qué mueve la fecha del pase |
|--------|------------------------------|
| Editar la tarjeta (nombre, premio, titular, pie) | `programs.updated_at`, y se avisa por push a los iPhones de ese programa |
| Cambiar color (solo si cambia de verdad) o logo | `tenants.brand_updated_at`, y se avisa a todos los iPhones del negocio |
| **Despliegue de esta migración** | Las dos columnas se crean con `DEFAULT now()`: **todos los pases guardados se descargan de nuevo con el diseño nuevo** |
| Un cambio futuro de la plantilla | Una migración de datos `UPDATE programs SET updated_at = now()` |

Riesgos conocidos:
- Apple dice que "los push **no están garantizados**"; el pase se refresca cuando el teléfono quiere.
- El web service y APNs tienen pruebas locales (`tests/unit/apple-pass.test.ts`, `tests/integration/wallet.test.ts`), pero **nunca se probaron contra Apple real**.
- Cambiar la plantilla notifica a todos los dispositivos de golpe; con negocios muy grandes conviene una cola.

### 7b. ¿El barcode de un pase de Apple puede rotar cada minuto?

**No de forma práctica: es fijo.** El valor del barcode va dentro del pase firmado. Se puede cambiar solo mandando un pase nuevo por el mecanismo de actualización (push + descarga), que Apple no garantiza ni está pensado para cada minuto. Apple Wallet no tiene un barcode dinámico propio.

Esto ya está resuelto en el diseño actual (verificado en `src/lib/security/qr-signing.ts`):

| Canal | Código | Vigencia |
|-------|--------|----------|
| Web | `LC1.<negocio>.<tarjeta>.<expira>.<firma>` | **90 s** |
| Pase de Wallet | `LC1W.<negocio>.<tarjeta>.<firma>` | **No vence** |

Qué pasa con el anti-fraude con un código fijo:

| Defensa | Estado hoy | Cambio |
|---------|-----------|--------|
| Solo un empleado del mismo negocio puede aceptarlo (el negocio sale de su sesión) | Existe | Ninguno |
| Cooldown por tarjeta ("minutos entre sellos") | Existe | Ninguno |
| Clave de idempotencia por movimiento | Existe | Ninguno |
| El empleado ve el **nombre del cliente** en el scanner y puede compararlo con el pase o la persona | Existe | Hacerlo explícito en el flujo; el pase muestra el nombre como campo secundario |
| **Revocar un código filtrado** | **No existe.** `LC1W` es un HMAC de (negocio, tarjeta) sin versión: la única forma de invalidar uno hoy es cambiar el secreto de firma, lo que invalida los de todos | Añadir una versión por tarjeta dentro del código firmado y botón "regenerar" (requiere nuevo pase) |
| Alertas de uso anómalo (mismo código en dos sucursales en minutos) | No existe | Opcional, v2 |

Riesgo real: quien tenga una captura del QR del pase puede presentarlo, pero **necesita que un empleado lo escanee**, el cooldown limita la frecuencia, y el nombre en pantalla es la señal para detectar a alguien que no es el dueño. El canje de premios es el punto más sensible: conviene exigir confirmación del empleado (ya la exige) y, si se quiere, un PIN o nombre exacto.

### 7c. Medidas contra la documentación oficial de Apple

Fuente: *Wallet Developer Guide → Creating the Source for a Pass* (documentación de Apple archivada, "Updated 2018-01-16"). Las páginas actuales de `developer.apple.com/documentation/walletpasses` y de las Human Interface Guidelines **no devolvieron contenido** al consultarlas (se cargan con JavaScript), así que **no pude contrastar contra la versión actual**.

| Dato | Lo que dice la documentación | Estado |
|------|------------------------------|--------|
| `logo` | "El espacio asignado es 160 × 50 puntos; en la mayoría de los casos debe ser más angosto" | Confirmado (en puntos). Hoy el código usa 160×50 / 320×100 / 480×150, correcto |
| `icon` | "Debe medir 29 × 29 puntos" | Confirmado. Hoy 29 / 58 / 87, correcto |
| `strip` (iPhone 6 y posteriores) | "375 × 98 para boletos de evento, 375 × 144 para tarjetas de regalo y cupones, y **375 × 123 en todos los demás casos**" | Confirmado. `storeCard` no aparece por nombre: por lectura literal le toca 375 × 123 |
| `strip` detrás de campos primarios | "Se muestra **detrás de los campos primarios**" | Confirmado |
| Recorte | "Las imágenes se escalan (manteniendo proporción) para llenar el espacio; las de otra proporción se recortan **después de escalarse**" | Confirmado. No hay una regla específica de recorte lateral para el strip |
| Píxeles @2x/@3x | Solo dice que se entreguen original, @2x y @3x | **Derivado** (×2 y ×3): 750×246 y 1125×369 |
| Apple Watch | "No se muestra el strip" | Confirmado |
| Dependencia del tamaño del strip con barcode/campos primarios | No se menciona para iPhone 6 en adelante | Sin datos |

**Duda abierta (con el razonamiento correcto):** la página no aclara si un `storeCard` usado como tarjeta de regalo recibe el espacio de 375 × 144 pt en vez de 375 × 123 pt. Si ocurriera, Apple escalaría nuestro strip para **llenar** el espacio más alto: el factor es 144 / 123 ≈ 1,17 (el ancho pasa de 1125 a ≈ 1317 px). Como la imagen queda **más ancha que el espacio**, el sobrante se recorta en **los lados**, no en lo vertical (en vertical el strip escalado llena el alto exacto). Se pierden (1317 − 1125) / 2 = 96 px por lado en la imagen escalada, que equivalen a **≈ 82 px por lado** en las coordenadas del strip original. Con un margen lateral de 60 px, la casilla de cada extremo perdería 22 px de 155 (≈ 14 %); con **84 px de margen no se pierde nada** (82 < 84). Por eso el margen lateral es 84. La forma de salir de dudas es probarlo en un iPhone real (7d).

También: el límite numérico del barcode no se pudo confirmar (la página de referencia de claves de `pass.json` devolvió 404). El QR actual (≈ 122–132 caracteres) ya funciona en el scanner.

### 7d. Qué falta para generar un `.pkpass` de prueba de punta a punta

El código para generarlo y firmarlo ya existe. Falta todo lo que viene de Apple y el hosting:

| # | Qué | Quién | Notas |
|---|-----|-------|-------|
| 1 | **Cuenta de Apple Developer Program** (de pago, anual) | Tú | Sin esto no hay certificados. Cuenta personal alcanza |
| 2 | **Pass Type ID** (p. ej. `pass.com.tudominio.upwallet`) en Certificates, Identifiers & Profiles | Tú | |
| 3 | **Certificado del Pass Type ID**: crear un CSR (llave privada propia), subirlo y descargar el `.cer` | Tú, y yo te guío | Se convierte a PEM; la llave va protegida con contraseña opcional |
| 4 | **Certificado WWDR** de Apple (intermedio) | Tú | Se descarga de la página de autoridad de certificación de Apple |
| 5 | **Team ID** | Tú | Lo ves en tu cuenta |
| 6 | Cargar en `.env`: `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`, `APPLE_WWDR_CERT_BASE64`, `APPLE_PASS_SIGNER_CERT_BASE64`, `APPLE_PASS_SIGNER_KEY_BASE64`, (`..._PASSPHRASE`), `APPLE_APNS_HOST` | Tú, yo reviso | El código exige el grupo completo o nada |
| 7 | Un **iPhone real** | Tú | No confirmado que el simulador acepte pases con firma real |
| 8 | **URL pública con HTTPS** en `NEXT_PUBLIC_APP_URL` | Hosting (o un túnel temporal) | Wallet exige HTTPS para el web service. Para **solo abrir** el pase en el iPhone basta mandarlo por AirDrop o correo, sin URL pública |
| 9 | Base de datos en la nube (Neon) | Tú | Pendiente de antes; necesaria con hosting real |

Orden recomendado:

| Paso | Qué | Qué prueba | Depende de |
|------|-----|-----------|-----------|
| 1 | Cuenta de Apple Developer + Pass Type ID + certificados (1 a 6) | Qué la firma sea válida | — |
| 2 | Generar un `.pkpass` con el **diseño actual**, enviarlo por AirDrop al iPhone | Firma, certificados, que el pase se agrega y se ve | Paso 1 |
| 3 | Publicar la app con HTTPS (Neon + hosting, o un túnel para pruebas) | Web service y registro del dispositivo | Paso 2 |
| 4 | Sellar desde el scanner y ver que el pase se actualiza por push | APNs, `refreshPasses`, el hueco de 7a (3) | Paso 3 |
| 5 | Implementar el strip y el rediseño, y pasar la **prueba obligatoria de abajo** | El diseño final | Pasos 2 a 4 (se puede ir en paralelo con el paso 2) |

**Prueba obligatoria en iPhone real (antes de dar el strip por bueno):**

| # | Qué comprobar | Por qué |
|---|---------------|---------|
| 1 | El PNG **transparente** se dibuja sobre el color `brand` sin recuadro, halo, línea ni cambio de tono entre el strip y el resto del pase | Es la suposicion central de que el strip herede el `backgroundColor` |
| 2 | Las casillas de los **dos extremos** no se recortan, en 375x123 y, si aparece, en 375x144 | Valida la zona segura de 84 px y la duda de 7c |
| 3 | Con el strip **sin campos primarios**, el pase no queda con huecos raros ni el strip se solapa con el encabezado o los campos | Confirma la estructura de 2.2 |
| 4 | Encabezado `VISITAS  7/12`, `CLIENTE` y `PREMIO` legibles sobre el color de marca (probar con un color claro y uno oscuro) | Contraste del texto del sistema |
| 5 | Los sellos y el regalo de las casillas llenas (recorte transparente) se leen bien | El recorte muestra el color del pase |
| 6 | `icon.png` opaco en pantalla de bloqueo y aviso "Tus visitas ahora son ..." tras sellar | Etiqueta unificada y push |
| 7 | Probar con N de 2, 5, 7 y 12, y con un programa de más de 12 (sin strip) | Reparto balanceado, filas centradas y el caso anterior al límite |
| 8 | Dos tamaños de iPhone si es posible | Escalado del strip |

Lo que **si** se puede hacer sin cuenta de Apple: ver el strip como PNG y la tarjeta web. Lo que no se puede verificar sin los certificados y sin un iPhone: la firma y como lo dibuja Wallet.

---

## Historial

| Versión | Cambios |
|---------|---------|
| v4.1 | El dueño elige el tamaño del logo (40 a 100 %, migración 0013): tarjeta web, pase de Apple y vistas previas. La vista previa del panel muestra el pase de Apple Wallet (con pestaña para la tarjeta web). El logo por defecto pasa a ser la flecha de UpWallet (en la tarjeta web, el pase de Apple —solo el logo, sin el nombre en texto—, el icono y Google). Quitado el nombre del negocio junto al logo en el pase de Apple. Nueva `docs/card-template/plantilla-codigo.html` (web + Apple en un archivo editable con el CSS real; se regenera con `npx tsx scripts/build-card-template.ts`) |
| v4 | Se quitó la etiqueta "RECOMPENSAS" (el titular se queda debajo del logo). Documento pasa a describir lo implementado. Diseño recibido: Bricolage Grotesque, casillas circulares, QR a la derecha y tamaños nuevos (decisiones aprobadas). Pastilla y etiqueta de 34 a 36 px. Medidas reales del navegador. Cambios de diseño llegan a los pases guardados (migración 0012). Programas de 2 a 12 visitas con titular y pie. `VISITAS` en todo lo visible |
| v3 | Margen lateral del strip 60 a 84 px y correccion del razonamiento de recorte. Filas balanceadas. Strip transparente y prueba obligatoria. `VISITAS` unificado. QR a pantalla completa. Fuentes con comprobación de anchos |
| v2 | Alcance v1 solo Apple; plantilla única; 2 a 12 casillas; layout web rehecho; tokens; verificaciones a a d |
