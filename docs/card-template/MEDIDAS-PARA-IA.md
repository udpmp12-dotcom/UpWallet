# UpWallet: medidas y reglas de la tarjeta (para quien diseñe o programe la plantilla)

> **Cambio (2026-12):** la tarjeta web ya NO lleva titular ni pie, y el negocio ya no los escribe. Las medidas de abajo que los mencionan ("Titular", "Pie", filas 2 y 7, `headline`, `footer`) son históricas: ese espacio sobrante se reparte con `justify-content: space-between` entre las franjas restantes.

Léelo completo antes de proponer un diseño. Las cifras salen del código real (`src/lib/strip-svg.ts`, `src/lib/card-layout.ts`,
`src/modules/wallet/images.ts`, `src/modules/wallet/apple.ts`) y de `docs/CARD-TEMPLATE.md`.

## 1. Qué es el producto
SaaS en español (México): cada negocio da a sus clientes una **tarjeta de sellos**. Se muestra en **tres lugares**:

| Prioridad | Dónde | Libertad de diseño |
|---|---|---|
| 1 | **Apple Wallet** (pase `storeCard`) | Baja: solo color, logo, una imagen "strip" y campos de texto del sistema |
| 2 | **Tarjeta web** (página del cliente y vista previa del dueño) | Total (HTML/CSS) |
| 3 | Google Wallet | Baja; el logo se recorta en círculo |

El cliente vive en Wallet. Se diseña primero lo más restringido (Apple) y la web se adapta a ese lenguaje.

Palabra clave: internamente "sello"; **al cliente siempre se le dice "visitas"**.

## 2. Datos que cambian

| Dato | Quién lo define | Límites |
|---|---|---|
| Color de marca (`#RRGGBB`) | Negocio. Es el fondo del pase | Por defecto `#000000` |
| Color del texto | **Automático**: blanco o negro por contraste (WCAG) | No se elige |
| Logo | Negocio (PNG/JPG/WebP, hasta 512 KB, se guarda ≤512 px) | Sin logo: logo por defecto (flecha de UpWallet, del color del texto) |
| Tamaño del logo | Negocio: **40 a 100 %** de la caja máxima | 100 % es el tope |
| Titular (solo web) | Negocio | Máx. **40 caracteres**, 2 líneas |
| Pie (solo web) | Negocio | Máx. **40 caracteres**, 1 línea. `{n}` = visitas necesarias |
| Premio | Negocio | Texto libre, hasta 80 caracteres |
| Nº de casillas (N) | Negocio | **2 a 12**. La **última casilla es el premio**, así que hay N-1 de visita |
| Nombre del cliente, visitas, QR | Dinámico por cliente | |

## 3. Apple Wallet (pase `storeCard`)

### 3.1 Qué dibuja Apple y qué dibujamos nosotros
- **Lo dibuja Apple, sin que podamos cambiarlo:** la tipografía, el tamaño y la posición de los campos de texto; las etiquetas (siempre en mayúsculas pequeñas); el recuadro blanco del QR (centrado abajo); las esquinas y el degradado del pase.
- **Lo controlamos:** `backgroundColor`, `foregroundColor` (texto), `labelColor`, el logo, el icono y **una imagen "strip"**.
- **El strip es el único lugar con libertad total.** Se genera en el servidor desde un SVG con `sharp` y es un PNG de **fondo transparente**: lo que no se dibuja deja ver el color de marca.
- **No pongas TEXTO dentro del strip.** Las fuentes del servidor no son fiables. Solo formas, iconos y trazos vectoriales (los números, si hicieran falta, como trazos).
- No asumas que Apple soporta imagen de fondo, miniatura u otros elementos en este tipo de pase.

### 3.2 Imágenes del pase

| Archivo | Puntos (pt) | @1x | @2x | @3x | Transparencia |
|---|---|---|---|---|---|
| `icon` | 29 × 29 | 29 | 58 | 87 | **NO**: va opaco sobre el color de marca |
| `logo` | hasta **160 × 50** | 160×50 | 320×100 | 480×150 | Sí |
| `strip` | **375 × 144** | 375×144 | 750×288 | **1125×432** | **Sí** (PNG RGBA) |

El logo se muestra del tamaño de su imagen y nunca más grande que 160×50 pt. Con el control de tamaño del dueño, al 50 % sale de 80×25 / 160×50 / 240×75.

### 3.3 Estructura de campos (orden en el pase)

| Zona | Contenido |
|---|---|
| Encabezado (arriba a la derecha) | `VISITAS  2/8` |
| Logo (arriba a la izquierda) | Logo del negocio o el por defecto. **Sin nombre en texto** |
| Strip | Cuadrícula de casillas |
| Primarios | **No se usan**: el strip va detrás de ellos y el texto chocaría con las casillas |
| Secundarios | `CLIENTE` |
| Auxiliares | `PREMIO` (cambia a `¡PREMIO DISPONIBLE!` cuando ya lo ganó) |
| Código | QR de Apple |
| Aviso de pantalla de bloqueo | `Tus visitas ahora son %@` |

Al cliente solo se le puede **ocultar** o **mostrar** un campo; no se puede cambiar su estilo.

### 3.4 Strip: medidas exactas (1125 × 432 px @3x)

Las casillas se agrandan para llenar el strip (así el pase se ve más compacto, con menos "aire"). El diámetro lo calcula `stampSize()` en `src/lib/strip-svg.ts`: lo más grande que cabe en ancho y en alto.

| Parámetro | Valor |
|---|---|
| Separación horizontal y vertical | **18** |
| Zona segura lateral | **84** a cada lado (Apple puede recortar ≈82 px por lado si reescala el strip); el aro del premio (≈10 px) cuenta dentro |
| Margen vertical (2 filas) | 36 |
| Diámetro con 2 filas | `min(171, ancho)`: **171** para N de 7 a 8; **141** para N = 11 o 12 (filas de 6) |
| Diámetro con 1 fila (N ≤ 6) | `min(220, ancho)`: **220** para N = 2; **141** para N = 6 |
| Contorno de casilla vacía | 5 a escala 1 (se escala con la casilla) |
| Bloque de casillas | Centrado en vertical y cada fila centrada en horizontal |

Las piezas (casilla llena, vacía, premio) están dibujadas a 137 px y se **escalan** con `scale(D/137)`.

### 3.5 Reparto de casillas por fila
`filas = ceil(N/6)`, `por fila = ceil(N/filas)`, la última fila lleva el resto. Cada fila se centra.

| N | Filas | Reparto |
|---|---|---|
| 2, 3, 4, 5, 6 | 1 | N |
| 7 | 2 | 4 + 3 |
| 8 | 2 | 4 + 4 |
| 9 | 2 | 5 + 4 |
| 10 | 2 | 5 + 5 |
| 11 | 2 | 6 + 5 |
| 12 | 2 | 6 + 6 |

### 3.6 Estados de casilla

| Estado | Dibujo |
|---|---|
| **lleno** | Disco relleno con el color del texto (`fg`) y el icono como **recorte transparente** |
| **vacio** | Solo contorno, `fg` al 60 % |
| **premio-pendiente** (última casilla, visitas < N) | Contorno `fg` al 60 % + icono de regalo en `fg` |
| **premio-disponible** (visitas ≥ N) | Disco relleno + aro `fg` al 28 % + regalo recortado |

Los iconos actuales están en `docs/card-template/` (`sello-lleno.svg`, `premio.svg`, `insignia.svg`) y se usan desde `src/lib/card-art.ts`.

## 4. Tarjeta web

- **Lienzo 1024 × 1536 px** (2:3), esquinas de 50 px. Se escala al ancho disponible con `cqw` (en el CSS, `--u = 100cqw / 1024`). En la página del cliente mide hasta 440 px de ancho.
- **Texto mínimo: 36 px en el lienzo.**
- Tipografía: **Plus Jakarta Sans** (700 en todo: titular, nombre, cifras, pastilla, etiquetas y pie).

| # | Elemento | x | y | Ancho × alto |
|---|---|---|---|---|
| 1 | Logo / insignia | 64 | 64 | 190 × 190 |
| 2 | Titular (2 líneas siempre) | 64 | 284 | 896 × 188 |
| 3 | `VISITAS` / `7 / 12` | 64 | 510 | 896 × 44 |
| 4 | Cuadrícula de casillas | 64 | 572 | 896 × 356 |
| 5 | Línea divisoria | 64 | 970 | 896 × 2 |
| 6 | Zona inferior (nombre + pastilla a la izquierda, QR a la derecha) | 64 | 1004 | 896 × 400 |
| 7 | Pie | 64 | 1428 | 896 × 44 |

Márgenes de 64 arriba, abajo y a los lados. Zona inferior: columna izquierda de 464, separación de 32 y caja del QR de **400 × 400** (x = 560 a 960).

Casillas (separación 20): `diámetro = min(168, floor((896 − (columnas−1)×20) / columnas))`.

| Columnas de la fila más ancha | Casilla |
|---|---|
| 1 a 4 | 168 |
| 5 | 163 |
| 6 | 132 |

El icono mide el 60 % de la casilla. En la web el icono de una casilla llena va en el color de marca.

Reglas de texto: titular hasta 92 px bajando de 2 en 2 hasta 56 px; nombre del cliente hasta 112 px bajando hasta 48 px y luego "…"; pastilla, etiquetas y pie a 36 px.

## 5. Qué se quiere poder personalizar (pendiente de diseñar)

El dueño no sabe diseñar. Cada opción necesita **valores permitidos** y un **valor por defecto sensato**:

1. Icono del sello obtenido (estrella, taza, corazón, check, tijeras, llave, auto, pizza…) y subir uno propio.
2. Icono del último sello / premio (regalo, trofeo, estrella…).
3. Forma del sello: círculo, cuadrado redondeado, hexágono.
4. Estilo del sello obtenido (sólido, contorno, doble tono) y del pendiente (contorno, punteado, tenue).
5. Colores: fondo, sellos obtenidos, sellos pendientes.
6. Tamaño y alineación del logo.
7. Qué campos mostrar: `VISITAS`, `CLIENTE`, `PREMIO`.
8. Temas prediseñados (Minimal, Atrevido, Suave) que combinan lo anterior.

## 6. Problemas del diseño actual (captura en iPhone)
- Demasiados elementos de texto compitiendo: `VISITAS`, `CLIENTE`, `PREMIO` y el QR.
- Jerarquía débil: debe destacar el contador de visitas.
- Hueco grande entre los campos y el QR.
- Casillas pequeñas respecto al ancho del pase.
- El `PREMIO` sale todo en mayúsculas y se ve pesado.
- Un logo con fondo blanco cuadrado se ve pegado a la esquina.

## 7. Qué entregar
1. 2 o 3 temas visuales del pase en estos estados: 0 visitas, la mitad, completo con premio disponible, y con N = 4, 8 y 12.
2. El **SVG del strip parametrizado** (tamaño del sello, separación, márgenes, posiciones por N) respetando la zona segura de 84 px y sin texto.
3. Qué texto va en cada campo y en qué orden.
4. HTML/CSS de la tarjeta web con variables CSS (`--bg`, `--fg`, `--stamp-on`, `--stamp-off`, `--radius`…), con la estructura de `plantilla-codigo.html`.
5. La lista de ajustes que se guardan por negocio (nombre, tipo, valores permitidos, valor por defecto).
6. Una lista corta de decisiones de diseño y por qué reducen la saturación.

## 8. Archivos de referencia
- `docs/card-template/plantilla-codigo.html`: tarjeta web y pase de Apple en un archivo editable.
- `src/lib/strip-svg.ts`, `src/lib/card-layout.ts`: el dibujo del strip y el reparto de casillas.
- `docs/CARD-TEMPLATE.md`: especificación completa.
