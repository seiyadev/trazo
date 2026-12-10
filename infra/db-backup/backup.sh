#!/bin/sh
# Volcado de Postgres (pg_dump | gzip) al bucket de respaldos de la base, conservando los
# últimos DB_BACKUP_KEEP. Corre al arrancar y luego cada DB_BACKUP_INTERVAL_SECONDS; si falla
# (p. ej. el bucket aún no existe), reintenta antes. `db-backup once` hace uno y termina;
# `db-backup restore-check` prueba restaurar el último; `db-backup health` es el healthcheck.
set -eu

: "${S3_ENDPOINT:?Falta S3_ENDPOINT}"
: "${S3_BUCKET:?Falta S3_BUCKET}"
KEEP="${DB_BACKUP_KEEP:-14}"
INTERVAL="${DB_BACKUP_INTERVAL_SECONDS:-86400}"
RETRY="${DB_BACKUP_RETRY_SECONDS:-300}"
PREFIX="postgres/"
# Marca del último volcado que llegó al bucket: el healthcheck mira su antigüedad.
LAST_OK=/tmp/db-backup-last-ok
# Margen sobre el intervalo antes de declararse enfermo: deja pasar algunos reintentos.
HEALTH_GRACE_SECONDS=3600

s3() { aws --endpoint-url "$S3_ENDPOINT" "$@"; }

backup_once() {
  stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
  name="trazo-$stamp.sql.gz"
  file="/tmp/$name"
  # Sin pipefail en sh: el volcado va a un archivo aparte para no perder su código de salida.
  pg_dump --no-owner --no-privileges --file=/tmp/dump.sql || return 1
  gzip -9 -c /tmp/dump.sql > "$file" || return 1
  rm -f /tmp/dump.sql
  s3 s3 cp --only-show-errors "$file" "s3://$S3_BUCKET/$PREFIX$name" || return 1
  rm -f "$file"
  # El nombre lleva la fecha UTC: orden alfabético = orden de antigüedad.
  s3 s3 ls "s3://$S3_BUCKET/$PREFIX" | awk '{print $4}' | grep '^trazo-' | sort -r | tail -n +"$((KEEP + 1))" |
    while read -r old; do
      s3 s3 rm --only-show-errors "s3://$S3_BUCKET/$PREFIX$old" || return 1
    done
  touch "$LAST_OK"
  echo "db-backup: $name"
}

# Sano si el último volcado subido no tiene más de un intervalo (más el margen).
healthy() {
  [ -f "$LAST_OK" ] || return 1
  age=$(($(date +%s) - $(stat -c %Y "$LAST_OK")))
  [ "$age" -le "$((INTERVAL + HEALTH_GRACE_SECONDS))" ]
}

# Simulacro de restauración: baja el volcado más reciente, lo carga en una base temporal y
# cuenta las tablas. Es el mismo procedimiento que restaurar de verdad.
restore_check() {
  latest=$(s3 s3 ls "s3://$S3_BUCKET/$PREFIX" | awk '{print $4}' | grep '^trazo-' | sort -r | head -n 1)
  [ -n "$latest" ] || { echo "db-backup: no hay volcados" >&2; return 1; }
  s3 s3 cp --only-show-errors "s3://$S3_BUCKET/$PREFIX$latest" /tmp/restore.sql.gz || return 1
  dropdb --if-exists trazo_restore_check && createdb trazo_restore_check || return 1
  gunzip -c /tmp/restore.sql.gz | psql --quiet --set ON_ERROR_STOP=1 --dbname=trazo_restore_check > /dev/null || return 1
  tables=$(psql --tuples-only --no-align --dbname=trazo_restore_check \
    --command "select count(*) from information_schema.tables where table_schema = 'public'")
  dropdb trazo_restore_check
  rm -f /tmp/restore.sql.gz
  echo "db-backup: $latest restaurado ($tables tablas)"
}

case "${1:-}" in
  once)
    backup_once
    exit $?
    ;;
  restore-check)
    restore_check
    exit $?
    ;;
  health)
    healthy
    exit $?
    ;;
esac

while true; do
  if backup_once; then
    sleep "$INTERVAL"
  else
    echo "db-backup: falló; reintento en ${RETRY}s" >&2
    sleep "$RETRY"
  fi
done
