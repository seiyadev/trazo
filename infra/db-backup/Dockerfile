# Volcado diario de Postgres a un bucket S3 (R2 en producción, RustFS en local).
FROM postgres:17-alpine
RUN apk add --no-cache aws-cli
COPY aws-config /etc/trazo/aws-config
COPY --chmod=0755 backup.sh /usr/local/bin/db-backup
ENV AWS_CONFIG_FILE=/etc/trazo/aws-config
USER postgres
ENTRYPOINT ["db-backup"]
