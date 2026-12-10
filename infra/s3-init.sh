#!/bin/sh
# Crea los buckets de trazo en el S3 local y permite al origen de la app subir y bajar
# archivos con URLs prefirmadas. Es idempotente: se puede correr en cada arranque.
set -eu

ENDPOINT="http://s3:9000"
CORS=$(printf '{"CORSRules":[{"AllowedOrigins":["%s"],"AllowedMethods":["GET","PUT"],"AllowedHeaders":["*"],"MaxAgeSeconds":3600}]}' "$APP_ORIGIN")

for bucket in $BUCKETS; do
  if ! aws --endpoint-url "$ENDPOINT" s3api head-bucket --bucket "$bucket" >/dev/null 2>&1; then
    aws --endpoint-url "$ENDPOINT" s3api create-bucket --bucket "$bucket" >/dev/null
  fi
  aws --endpoint-url "$ENDPOINT" s3api put-bucket-cors --bucket "$bucket" --cors-configuration "$CORS"
  echo "s3-init: $bucket listo"
done
