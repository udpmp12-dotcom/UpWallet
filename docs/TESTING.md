# Pruebas

```bash
npm test                 # toda la suite (unitarias + integración)
npm run test:unit        # sin base de datos
npm run test:integration
npm run typecheck && npm run lint
```

## Cómo funcionan
- **Vitest.** `tests/setup/global.ts` recrea una base **`loyalty_test`** desde cero en cada corrida y le aplica las
  migraciones reales; nunca toca tu base de desarrollo. Usa `TEST_DATABASE_ADMIN_URL` o, en local, `DATABASE_MIGRATION_URL`
  de `.env.local` (el servidor Postgres debe estar levantado).
- **RLS real:** la app se conecta con el mismo usuario pero *actuando como* `app_user` (`options=-c role=app_user`), así
  las pruebas ejercitan el aislamiento de verdad sin conocer ni cambiar la contraseña de `app_user`.
- Cada prueba crea sus propios negocios con los servicios reales (`tests/helpers/db.ts`); no comparten datos.
- Las acciones de servidor se prueban de verdad: `next/headers`, `next/navigation` y `next/server` se simulan
  (`tests/setup/each.ts`), con una cookie y una IP simuladas por prueba.
- **Credenciales de wallet generadas al vuelo** (`tests/helpers/certs.ts`): no hay certificados ni llaves en el repo.
  Un servidor APNs HTTP/2 falso comprueba el certificado de cliente y el `topic`. Ninguna prueba llama a Google, Apple ni Stripe reales.
- **Stripe:** las pruebas de Checkout y portal usan `stripe-mock` (valida cada petición contra la API real) y se omiten
  si no está: `docker run -d -p 12111:12111 stripe/stripe-mock` y `STRIPE_MOCK_URL=http://127.0.0.1:12111 npm test`.
- Una prueba (contraseña de `app_user` en las migraciones) solo corre con `CI=true`, porque cambia un rol del servidor. **No uses `CI=true` contra tu Postgres de desarrollo**: te cambia la contraseña de `app_user` y tu `.env.local` deja de funcionar (si pasa: `ALTER ROLE app_user PASSWORD '...'` con el valor de `DATABASE_URL`).

## Qué cubre
| Área | Archivos |
|---|---|
| QR firmado, marca/contraste, logo hostil, planes, validadores, `.pkpass` (firma incluida), Google, env | `tests/unit/*` |
| RLS en todas las tablas, ledger inmutable, funciones `SECURITY DEFINER` | `integration/rls` |
| Login, bloqueo, sesiones, permisos, acciones de autenticación | `integration/auth` |
| Sellos, canje, cooldown, **concurrencia**, idempotencia, scanner | `integration/ledger` |
| Alta pública, enlace perdido, QR renovable | `integration/customers` |
| Apple web service, APNs, actualización de pases | `integration/wallet` |
| Webhook firmado, ciclo de la suscripción, límites de plan | `integration/billing` |
| Marca, logo público, edición de programas | `integration/branding-programs` |
| `/api/health`, script de migraciones | `integration/health`, `integration/migrate` |

## Humo del despliegue
`scripts/smoke-container.sh` migra una base nueva con la imagen de migraciones, arranca la app como `app_user`, exige
`/api/health` = 200, repite como superusuario y exige 503, y comprueba que sin variables el contenedor sale con código 1.
Úsalo solo contra un **Postgres desechable** (habilita el login de `app_user`). Corre en CI.

## Sobre estas pruebas
Se verificó que detectan fallos: se sabotearon migraciones de RLS y la suite falló en exactamente las pruebas esperadas.
No hay pruebas de navegador (Playwright) ni de carga; la cámara real y los teléfonos reales no se prueban aquí.
