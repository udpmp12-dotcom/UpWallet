# Despliegue

Guía para llevar LoyaltyCards a producción. Todo lo marcado como **verificado** se probó con las imágenes reales
(ver `scripts/smoke-container.sh`); lo marcado como **pendiente de verificar** depende de cuentas o servicios
externos que no se pudieron probar en desarrollo.

## 1. Requisitos
- **Postgres 15+** (probado con 17). Debe permitir crear roles (`app_user`) y `SECURITY DEFINER`.
- **HTTPS público** con dominio propio. Es obligatorio: la cookie de sesión es `__Host-session` (exige HTTPS), la cámara del
  scanner solo funciona en HTTPS, los pases de Apple exigen `webServiceURL` HTTPS y Google descarga el logo desde sus servidores.
- Un proxy o balanceador propio delante (Vercel, Cloudflare, nginx…) que **sobrescriba** `X-Forwarded-For`: el limitador de
  frecuencia confía en esa cabecera. Si la app queda expuesta directo, un atacante puede falsearla.

## 2. Variables de entorno
Ver `.env.example` (cada variable está documentada). Resumen:

| Variable | Obligatoria | Notas |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | sí | URL pública con `https://`. Se usa en enlaces, pases y retornos de Stripe |
| `DATABASE_URL` | sí | **Rol `app_user`** (sujeto a RLS). Nunca superusuario ni dueño de las tablas |
| `DATABASE_MIGRATION_URL` | solo para migrar | Rol dueño de las tablas |
| `QR_SIGNING_SECRET` | sí | `openssl rand -base64 48`. **No rotar sin plan**: invalida los pases de Wallet ya guardados |
| `STRIPE_*` (3) | no | Todo o nada. Sin ellas la facturación se desactiva y no hay límites de plan |
| `GOOGLE_WALLET_*` (2), `APPLE_*` | no | Todo o nada por grupo. Sin ellas el botón no se ofrece |

La app **valida el entorno al arrancar y termina con código 1** si algo falta o un grupo está a medias (verificado).

## 3. Base de datos: dos roles
1. Crea la base y un usuario **dueño** (el que corre migraciones). Ese rol se salta RLS: no se usa en la app.
2. Migra con la imagen de migraciones, que además crea `app_user` y le habilita el login:
   ```bash
   docker run --rm \
     -e DATABASE_MIGRATION_URL='postgres://dueno:...@host:5432/loyalty' \
     -e APP_DB_PASSWORD='contraseña-larga-para-app_user' \
     ghcr.io/TU_ORG/loyalty-cards:migrate
   ```
3. `DATABASE_URL` = `postgres://app_user:contraseña-larga-para-app_user@host:5432/loyalty`.

`GET /api/health` devuelve **503 si la app se conectó con un rol que se salta RLS** (superusuario, `BYPASSRLS` o dueño de
las tablas), porque eso desactivaría en silencio el aislamiento entre negocios. Úsalo como *readiness probe* (verificado).

### Neon (base recomendada)
1. Crea un proyecto en Neon (Postgres 17). Copia **dos** cadenas de conexión del botón *Connect*:
   - **Directa** (host sin `-pooler`) → `DATABASE_MIGRATION_URL`, con el rol dueño (`neondb_owner`). Solo para migrar.
   - **Con pooler** (host con `-pooler`) → `DATABASE_URL`, pero con el rol `app_user` en lugar del dueño.
2. Migra con una contraseña nueva para `app_user` (el script crea el rol y le habilita el login):
   `DATABASE_MIGRATION_URL='…directa…' APP_DB_PASSWORD='…larga y aleatoria…' node scripts/migrate.mjs`
3. Arma `DATABASE_URL` con el usuario `app_user`, esa contraseña, el host con `-pooler` y `?sslmode=require`.
4. Comprueba `/api/health`: debe dar 200. Si da 503, la app se conectó con un rol que se salta el aislamiento.
5. Neon duerme el cómputo del plan gratis tras unos minutos sin uso: la primera petición tarda ~1 s más. Los respaldos
   (restauración a un punto en el tiempo) tienen una ventana corta en el plan gratis; **prueba una restauración**.

## 4. Construir y ejecutar
```bash
docker build --target runner  -t loyalty-cards:TAG .          # la app (destino por defecto)
docker build --target migrate -t loyalty-cards:TAG-migrate .  # el trabajo de migraciones
docker run -p 3000:3000 --env-file produccion.env loyalty-cards:TAG
```
- El build **no necesita secretos ni variables**: no se hornean en la imagen. Corre como usuario no-root; ~340 MB.
- Incluye `HEALTHCHECK` contra `/api/health`.
- `npm run build` + `npm start` funcionan igual si no usas Docker (Node 22).

## 5. Orden de despliegue y rollback
1. **Migrar primero**, luego desplegar la app nueva. Las migraciones deben ser compatibles hacia atrás (agregar antes de
   quitar) para que la versión anterior siga funcionando durante el cambio.
2. Las migraciones **no tienen reversa automática**. Haz un respaldo antes de migrar y **prueba la restauración**.
3. Rollback de la app: vuelve a la imagen anterior (si la migración fue aditiva, sigue funcionando).

## 6. Limitaciones que debes conocer antes de escalar
- **Limitador de frecuencia:** sin configurar vive en memoria (vale para UNA instancia). Con **más de una réplica** (o
  serverless) define `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` (ambas, o ninguna) y el contador pasa a ser
  compartido (`INCR` + `PEXPIRE NX`, ventana fija, sin dependencias nuevas). Si Redis no responde (750 ms de tope) se
  degrada al contador local y se registra `rate limit: Redis no disponible`; durante la caída los límites se multiplican
  por réplica, y se reintenta Redis cada 10 s. Vigila ese log. Los límites de una IP detrás de un proxy dependen de
  `x-forwarded-for` (ver `clientIp`). El **bloqueo por cuenta** de logins y las claves de idempotencia están en la base
  de datos y valen con cualquier número de réplicas.
- No hay `Content-Security-Policy` todavía (los demás encabezados de seguridad sí). Añadirla requiere *nonces* con Next.
- Los límites del plan son suaves: dos altas simultáneas justo en el tope pueden pasarse por una.
- El aviso a Apple tras un cambio de marca va a todos los dispositivos del negocio en una sola tanda.

## 7. Stripe (modo test primero)
1. Crea un producto con un **precio recurrente** y copia su `price_...` → `STRIPE_PRICE_PRO`.
2. Webhook: endpoint `https://TU_DOMINIO/api/webhooks/stripe`, eventos `customer.subscription.created`, `.updated` y
   `.deleted`. Copia el secreto `whsec_...` → `STRIPE_WEBHOOK_SECRET`.
3. Guarda la configuración del **Customer portal** en el dashboard de Stripe (sin ella el portal no abre).
4. Pasa a modo live cambiando las tres variables; los clientes de modo test no existen en live.
Verificado contra `stripe-mock` y webhooks firmados localmente; **pendiente de verificar con una cuenta real de Stripe**.

## 8. Wallets
- **Google:** Google Pay & Wallet Console → emisor y cuenta de servicio con acceso a la Wallet API. Las clases
  se crean como `UNDER_REVIEW`: fuera de cuentas de prueba requieren aprobación de Google.
- **Apple:** Pass Type ID + certificado de Apple Developer. Convierte a PEM y a base64 sin saltos:
  ```bash
  openssl pkcs12 -in pass.p12 -clcerts -nokeys -out signer.pem
  openssl pkcs12 -in pass.p12 -nocerts -nodes -out signer.key
  base64 -i signer.pem | tr -d '\n'     # APPLE_PASS_SIGNER_CERT_BASE64 (igual para la llave y el WWDR G4)
  ```
  Para pases de desarrollo usa `APPLE_APNS_HOST=api.sandbox.push.apple.com`.
- **Pendiente de verificar con cuentas y teléfonos reales:** que los pases se acepten y se actualicen solos. La estructura
  y la firma sí están validadas con certificados de prueba.

## 9. Lista de salida a producción
- [ ] `QR_SIGNING_SECRET` y contraseñas generados al azar y guardados en un gestor de secretos.
- [ ] `DATABASE_URL` usa `app_user`; `/api/health` responde 200.
- [ ] Respaldos automáticos de Postgres y **restauración probada**.
- [ ] Alertas sobre `/api/health` y sobre logs con `"level":"error"` (los logs son JSON, sin datos personales).
- [ ] Una sola réplica, o limitador de frecuencia movido a Redis.
- [ ] Stripe en modo live con el webhook confirmado por un evento real; portal configurado.
- [ ] Política de privacidad y aviso para los clientes finales (se guarda nombre, teléfono y, opcional, email, con consentimiento).
- [ ] Revisar `docs/ARCHITECTURE.md` (seguridad) y las limitaciones de la sección 6.
