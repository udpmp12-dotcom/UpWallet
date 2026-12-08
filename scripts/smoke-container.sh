#!/usr/bin/env bash
# Prueba de humo del despliegue con las imagenes REALES: migra una base nueva con la imagen de migraciones,
# levanta la app conectada como app_user y comprueba /api/health. Despues repite con un superusuario y exige 503.
#
# Reproduce el procedimiento de produccion, incluido habilitar el login de app_user (APP_DB_PASSWORD), que es un
# rol del SERVIDOR: usalo solo contra un Postgres DESECHABLE (CI o un contenedor temporal), nunca contra el tuyo.
#
#   PGPASSWORD=... APP_IMAGE=loyalty-cards:test MIGRATE_IMAGE=loyalty-cards:migrate scripts/smoke-container.sh
#   (opcionales: PGPORT=5432 PGUSER=postgres)
set -euo pipefail

: "${PGPASSWORD:?define PGPASSWORD (contrasena del usuario administrador del Postgres desechable)}"
: "${APP_IMAGE:?define APP_IMAGE}"
: "${MIGRATE_IMAGE:?define MIGRATE_IMAGE}"
PGPORT="${PGPORT:-5432}"
PGUSER="${PGUSER:-postgres}"
HOST="host.docker.internal" # el contenedor llega al Postgres publicado en el host
DB="smoke_$(date +%s)_$$"
APP_PW="smoke-$(head -c 12 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9')"
QR_SECRET="$(head -c 48 /dev/urandom | base64 | tr -d '\n=+/')"
CONTAINERS=()

psql_admin() { docker run --rm --add-host=host.docker.internal:host-gateway -e PGPASSWORD postgres:17 psql -h "$HOST" -p "$PGPORT" -U "$PGUSER" -d postgres -v ON_ERROR_STOP=1 -qtAc "$1"; }
cleanup() {
  for c in "${CONTAINERS[@]:-}"; do [ -n "$c" ] && docker rm -f "$c" >/dev/null 2>&1 || true; done
  psql_admin "drop database if exists $DB with (force)" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() { echo "FALLO: $*" >&2; exit 1; }
wait_http() { # url, intentos
  for _ in $(seq 1 "$2"); do curl -s -o /dev/null "$1" && return 0; sleep 1; done
  return 1
}
start_app() { # nombre, puerto, DATABASE_URL
  docker run -d --name "$1" --add-host=host.docker.internal:host-gateway -p "127.0.0.1:$2:3000" \
    -e NEXT_PUBLIC_APP_URL="http://localhost:$2" -e DATABASE_URL="$3" -e QR_SIGNING_SECRET="$QR_SECRET" \
    "$APP_IMAGE" >/dev/null
  CONTAINERS+=("$1")
}

echo "1) crear base $DB"
psql_admin "create database $DB"

echo "2) migrar con la imagen de migraciones (+ habilitar login de app_user)"
docker run --rm --add-host=host.docker.internal:host-gateway \
  -e DATABASE_MIGRATION_URL="postgres://$PGUSER:$PGPASSWORD@$HOST:$PGPORT/$DB" -e APP_DB_PASSWORD="$APP_PW" \
  "$MIGRATE_IMAGE" | sed 's/^/   /'

echo "3) app conectada como app_user: /api/health debe dar 200"
start_app smoke-app 3180 "postgres://app_user:$APP_PW@$HOST:$PGPORT/$DB"
wait_http http://127.0.0.1:3180/api/health 60 || { docker logs smoke-app; fail "la app no respondio"; }
code="$(curl -s -o /tmp/smoke-health.json -w '%{http_code}' http://127.0.0.1:3180/api/health)"
[ "$code" = "200" ] || { cat /tmp/smoke-health.json; docker logs smoke-app; fail "health dio $code (esperado 200)"; }
grep -q '"status":"ok"' /tmp/smoke-health.json || fail "health no dijo ok"
[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3180/login)" = "200" ] || fail "/login no dio 200"
echo "   health=200, /login=200"

echo "4) misma base conectada como SUPERUSUARIO: /api/health debe dar 503 (RLS se saltaria)"
start_app smoke-super 3181 "postgres://$PGUSER:$PGPASSWORD@$HOST:$PGPORT/$DB"
wait_http http://127.0.0.1:3181/login 60 || fail "la app (superusuario) no respondio"
code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3181/api/health)"
[ "$code" = "503" ] || fail "health como superusuario dio $code (esperado 503)"
echo "   health=503"

echo "5) sin variables de entorno el contenedor debe terminar con codigo 1"
docker run -d --name smoke-noenv "$APP_IMAGE" >/dev/null; CONTAINERS+=("smoke-noenv")
sleep 6
exit_code="$(docker inspect --format '{{.State.ExitCode}}' smoke-noenv)"
[ "$(docker inspect --format '{{.State.Status}}' smoke-noenv)" = "exited" ] && [ "$exit_code" = "1" ] || fail "sin variables no termino con codigo 1"
echo "   salio con codigo 1"

echo "OK: prueba de humo del despliegue superada"
