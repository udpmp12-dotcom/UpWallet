# Sellos

Los sellos que el negocio puede elegir para las casillas llenas de su tarjeta (web y pase de Apple Wallet).

**Formato de cada SVG** (lo valida `scripts/build-stamps.mjs`, que falla con un mensaje claro si algo no cumple):
- `viewBox="0 0 100 100"`.
- Un círculo blanco de fondo (`r="48"`, `fill="#fff"`) y UN dibujo negro (`fill="#000"`) encima. El círculo se descarta: la app dibuja su propia casilla.
- El dibujo puede ser `path` (solo comandos absolutos `M L H V C Q A Z`), `rect` (con `rx` y `rotate`) o `circle`.
- Un trazo (`stroke`) solo se admite sobre polígonos de rectas con `stroke-linejoin="round"` (como `01-nova.svg`); se "hornea" a relleno.
- Sin degradados, texto, imágenes, filtros, scripts ni referencias externas.
- El dibujo debe quedar a ≤ 40 del centro (de 50), para que no toque el borde de la casilla.

**Agregar uno nuevo**
1. Guarda el SVG aquí como `NN-nombre.svg`.
2. Agrega su nombre visible en `NAMES` de `scripts/build-stamps.mjs`.
3. `node scripts/build-stamps.mjs` regenera `src/lib/stamp-art.ts` (no se edita a mano).
4. Ajusta el número de sellos esperado en `tests/unit/stamps.test.ts`.

La estrella de siempre (`estrella`) no está aquí: vive en `src/lib/card-art.ts` y es el sello por defecto, para que las tarjetas
que ya existen no cambien. El regalo del premio tampoco cambia.
