# Arquitectura

SaaS multi-tenant de loyalty cards. Un solo proyecto Next.js (monolito modular): simple de operar hoy, y cada módulo se puede extraer a un servicio si algún día hace falta.

## Stack
- Next.js (App Router) + TypeScript estricto
- Postgres + Drizzle ORM (migraciones en `drizzle/migrations`)
- Stripe (billing), Google Wallet API y Apple PassKit (wallet)
- Validación con Zod en todos los bordes

## Las 3 superficies (route groups en `src/app`)
| Grupo | Quién | Ruta | Notas |
|---|---|---|---|
| `(dashboard)` | Dueño | `/dashboard/*` | Auth completa, rol `owner`. Menú: Inicio, Clientes, Empleados, Tarjetas, Métricas, Scanner, Facturación. **Tarjetas** une programa + marca: se elige o crea la tarjeta, se sube el logo y color, en dos paneles (Programa, Logo y color) con la vista previa en vivo al lado (debajo en celular), más el enlace para clientes y las acciones de archivar / quitar logo. La vista previa muestra la tarjeta del cliente (`CardView` y `StampCard`, los mismos componentes que usa el cliente y el Inicio) y se edita con el titular y el pie de la tarjeta (máx. 40 caracteres); las visitas del programa van de 2 a 12. **Tarjeta (plantilla única, `docs/CARD-TEMPLATE.md`):** un lienzo de 1024×1536 escalado con `cqw`, con la tipografía Bricolage Grotesque (`next/font`), casillas en cuadrícula de hasta 6 columnas (reparto en `src/lib/card-layout.ts`, compartido con el strip de Apple), QR dentro de la tarjeta que se amplía a pantalla completa al tocarlo, y barra de progreso para programas anteriores con más de 12 visitas. Marca: el logo de UpWallet (`public/upwallet.svg`, componente `UpWalletLogo`) va siempre en la barra del panel, el Scanner y el login/registro; el logo de cada negocio solo aparece en la tarjeta del cliente. Estilo del panel: minimalista en blanco y negro (sin cajas, líneas finas, cifras grandes); está en el último bloque de `globals.css` bajo `.dash` y se puede quitar para volver a la versión con acento azul. El Scanner y el login/registro usan la misma versión (bloque final, bajo `.scan` y `.auth`); las páginas del cliente (`.cust`) conservan los colores de la marca del negocio. **Inicio** (`/dashboard`) es el resumen: 4 cifras con comparación contra el periodo anterior, gráfica de visitas/canjes, la tarjeta en miniatura con el enlace para clientes y la actividad reciente. **Clientes** es una lista con búsqueda (nombre o teléfono), pestañas Todos / Con premio listo / Inactivos y páginas de 25, con sellos, última visita y estado (la arma el módulo `metrics`, de solo lectura). **Métricas** repite el estilo con 6 cifras (3 comparan contra el periodo anterior), la gráfica (visitas o canjes, componente compartido con el Inicio), el rendimiento por empleado y los clientes inactivos. **Facturación** muestra el plan con su estado y fecha de renovación, y el uso de clientes y empleados con barras contra los límites. **Empleados** (`/dashboard/staff`) lista y da de alta al equipo |
| `(scanner)` | Empleado | `/scan` | PWA con cámara, login por PIN, rol `staff` (el dueño también entra). Mismo estilo del panel pensado para celular: visor con esquinas, botones grandes (dar sello / canjear), progreso del cliente, búsqueda por teléfono y aviso de éxito. La lógica no cambió, solo la presentación |
| `(customer)` | Cliente final | `/c/[tenantSlug]` | Sin cuenta: alta por teléfono/email, entrega wallet |
| `(marketing)` / `(auth)` | Público | `/`, `/login`, `/login/staff`, `/signup` | El login, el de empleado y el registro comparten un layout (`.auth`) con el mismo estilo del panel; `ActionForm` (también usado en Empleados y en el registro del cliente) da los campos y el botón azul |

## Módulos de dominio (`src/modules/*`)
Cada módulo es dueño de sus datos y expone solo `service.ts`.

```
schema.ts      tablas Drizzle
validators.ts  esquemas Zod (entrada)
service.ts     lógica de negocio (única capa que toca la DB)
actions.ts     Server Actions: auth + validación + llama al service
```

Módulos: `tenants`, `staff`, `programs`, `customers`, `transactions`, `rewards`, `wallet`, `billing`, `notifications`.

Reglas:
1. `app/` y `components/` nunca importan de `schema.ts` ni hacen queries; solo llaman `actions`.
2. Un módulo no lee las tablas de otro: usa su `service`.
3. La lógica de puntos/sellos vive en `programs` + `transactions`, nunca en la UI.

## Modelo multi-programa (multiuso)
`programs.type` = `stamps | points | cashback | tiers | pass`, con `rules` en JSONB validado por Zod según el tipo. Todo movimiento es una fila **inmutable** en `transactions` (ledger append-only); el saldo se deriva, no se edita. Corregir = nueva transacción de ajuste.

## Seguridad (no negociable)
- **Aislamiento por tenant:** toda tabla de negocio lleva `tenant_id`. Se aplica Row Level Security en Postgres con `tenant_id` tomado de la sesión (`lib/db/tenant-context.ts`), así un bug en una query no filtra datos de otro negocio.
- **Dos roles de Postgres:** el dueño de las tablas corre migraciones (`DATABASE_MIGRATION_URL`, bypasea RLS); la app se conecta como `app_user` (`DATABASE_URL`, sujeto a RLS). Tras migrar: `ALTER ROLE app_user LOGIN PASSWORD '...'`. Conectar la app como superusuario o dueño desactiva el aislamiento.
- **Lecturas previas al tenant** (login por email, slug público, sesión) solo pasan por 3 funciones `SECURITY DEFINER` en `0001_rls.sql`; no hay otra forma de saltarse RLS.
- **Sesiones** en DB con token aleatorio (solo se guarda su hash SHA-256), cookie httpOnly. Passwords y PINs con scrypt; bloqueo de 15 min tras 5 fallos.
- **Autorización centralizada** en `lib/auth/permissions.ts` (roles `owner`, `staff`); se verifica en cada action, nunca solo en la UI.
- **QR firmado:** el QR del cliente (`LC1.<tenant>.<card>.<exp>.<hmac>`, `lib/security/qr-signing.ts`) vence a los 90 s y la tarjeta del cliente lo renueva cada 45 s. El tenant esperado sale de la sesión del empleado, no del QR. Una captura sirve poco tiempo, y el cooldown por tarjeta acota el abuso dentro de esa ventana (no es de un solo uso).
- **Ledger append-only:** `transactions` solo permite SELECT/INSERT a `app_user`; el saldo es `SUM(amount)`. Cada movimiento toma un lock por tarjeta (`pg_advisory_xact_lock`) y lleva `idempotency_key` + `staff_id`. Corregir = una transacción `adjust`.
- **Wallet (opcional, todo o nada por grupo):** el pase lleva un código estático firmado `LC1W.…` (un pase no puede rotar su QR); el scanner acepta ambos formatos. Google: enlace JWT firmado + `PATCH` del objeto tras cada movimiento. Apple: `.pkpass` firmado (sin campos primarios; el strip de 1125×369 con la cuadrícula de visitas, transparente, lo dibuja `wallet/strip.ts` con sharp a partir de los SVG de `docs/card-template/`; encabezado `VISITAS`), Web Service (`/api/wallet/apple/v1/*`, serial = id de tarjeta, `Authorization: ApplePass <HMAC>`) y push a APNs con el certificado del Pass Type ID. Tras sellar o canjear, `after()` actualiza los pases sin hacer esperar al empleado; un cambio de la tarjeta (`programs.updated_at`) o de la marca (`tenants.brand_updated_at`) también mueve la fecha del pase (`auth_wallet_updates`, migración 0012), así que llega a los pases ya guardados, y un fallo de Wallet nunca afecta al movimiento ya registrado.
- **Billing (Stripe, opcional):** el plan no se guarda, se deriva de `subscriptions.status` (`modules/billing/plans.ts` define límites: editar esa tabla cambia el producto). Solo los webhooks firmados cambian el estado; volver de Checkout no concede nada. El webhook verifica la firma sobre el cuerpo crudo, registra `evt_…` en la misma transacción que aplica el cambio (idempotente), ignora eventos más viejos que el último aplicado y descarta con 200 los conflictos permanentes (negocio inexistente, customer de otro negocio) para que Stripe no reintente por días. El `tenantId` viaja en la metadata de la suscripción. Sin Stripe configurado la facturación se desactiva y no hay límites. Al cancelar no se borra nada: solo se frenan altas nuevas. Los límites son suaves (dos altas simultáneas en el tope pueden pasarse por una).
- **Marca por negocio:** un color (`#RRGGBB`, validado también con un CHECK en la DB) y un logo guardado en `tenant_logos` (bytea, aislado por RLS). El logo se normaliza con `sharp` (formato por contenido, SVG/GIF rechazados, máx. 16 Mpx y 512 KB, se re-codifica a PNG ≤512 px sin metadatos) y se sirve público en `/api/brand/[slug]/logo` con ETag; sin logo devuelve el logo por defecto (`public/default-logo.png`, la flecha de UpWallet, teñida del color del texto) sobre un cuadro del color de marca (Google exige `programLogo`). El mismo logo por defecto va en la tarjeta web (CSS `mask`), en el pase de Apple (solo el logo, sin `logoText`; y el icono) y en las vistas previas; el módulo es `tenants/default-logo.ts`. El color del texto se deduce por contraste WCAG, no se guarda. El dueño también elige el **tamaño del logo** (`tenants.logo_scale`, 40 a 100 %, CHECK en la DB, migración 0013): es un % del máximo que cabe, porque Apple Wallet no deja pasar de 160×50 pt y el logo web ya llena su cuadro de 190 px. Aplica a la tarjeta web, al pase de Apple (se reduce la imagen del logo) y a las vistas previas; Google recorta el logo en círculo y no lo usa. Cambiarlo mueve `brand_updated_at` solo si el valor cambia. Al cambiar la marca, `after()` actualiza la clase en Google y avisa a los iPhones registrados.
- **Enlace perdido:** lo reemite el personal en persona (`rotateCardToken`): el token anterior deja de funcionar, el nuevo solo viaja en la respuesta (en la DB queda su hash) y se registra `staffId` + `cardId` en el log. Los pases de Wallet no se ven afectados (usan otras credenciales).
- **Editar programa:** nombre, premio y cooldown son libres; el número de sellos solo cambia mientras el programa no tenga movimientos (si no, se perjudicaría a quien ya ganó o acumuló). Para otro número: archivar y crear uno nuevo.
- **Despliegue y CI:** imagen `standalone` (no-root, sin secretos), migraciones como trabajo aparte con el rol dueño, `/api/health` que marca no saludable una conexión que se salte RLS, validación de entorno al arrancar (`instrumentation`). Ver `docs/DEPLOY.md` y `docs/TESTING.md`. El CI (`.github/workflows/ci.yml`) corre tipos, lint, la suite, el build y un humo de contenedor; la auditoría de dependencias (`scripts/audit.mjs`) lleva excepciones justificadas **con caducidad**.
- **Migraciones generadas:** revisar el orden del SQL de drizzle-kit. Las llaves foráneas compuestas pueden salir antes del `UNIQUE(id, tenant_id)` al que apuntan y la migración falla (`drizzle-kit migrate` sale con código 1 sin mensaje; probar con `psql` y `ON_ERROR_STOP`).
- **Métricas del dueño:** `modules/metrics` es solo lectura y la única excepción a "un módulo no lee las tablas de otro" (cruza clientes, ledger y programas). Corre bajo RLS (`withTenant`), periodos de 7/30/90 días UTC, y sale en `/dashboard/metrics` (solo rol `owner`). Inactivo = sin sellos en 30 días; si nunca selló, cuenta desde su alta. Aún no hay zona horaria por negocio.
- **Antifraude:** rate limit por empleado/cliente (`lib/security/rate-limit.ts`; memoria local o Upstash Redis compartido entre réplicas, con degradación a local si Redis cae), cooldown de un sello cada X minutos, `staff_id` en cada transacción para auditoría.
- **Idempotencia:** escaneos y webhooks llevan idempotency key para que un reintento no duplique sellos.
- **Webhooks** (Stripe, wallet): verificar firma antes de procesar.
- **Secretos** validados al arrancar con Zod en `lib/env`; nada de `process.env` suelto. Certificados y llaves fuera del repo.
- **Datos personales:** guardar lo mínimo del cliente final (teléfono/email), con consentimiento explícito al alta.

## Escalabilidad
- Monolito modular ahora; fronteras claras para extraer `wallet` o `notifications` a workers después.
- Trabajos pesados (push a wallets, envío masivo) por cola/jobs, no dentro del request.
- Índices por `(tenant_id, …)` en todas las tablas grandes (`transactions`).
- Logs estructurados (`lib/logger`) con `tenant_id` y `request_id`.

## Orden de construcción
1. Setup Next.js + Drizzle + env + logger
2. `tenants` + auth + RLS
3. `programs` (sellos) + `customers`
4. `transactions` + QR firmado + `/scan`
5. Dashboard dueño básico
6. `wallet` (Google primero, Apple después)
7. `billing` con Stripe
