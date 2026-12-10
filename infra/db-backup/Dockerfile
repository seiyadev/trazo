# Volcado diario de Postgres a un bucket S3 (R2 en producción, RustFS en local).
FROM postgres:17-alpine
RUN apk add --no-cache aws-cli
COPY aws-config /etc/trazo/aws-config
COPY --chmod=0755 backup.sh /usr/local/bin/db-backup
ENV AWS_CONFIG_FILE=/etc/trazo/aws-config
USER postgres
# Enfermo hasta el primer volcado subido y cuando el último es más viejo que un intervalo:
# así Coolify avisa si los respaldos de la base dejan de llegar a S3.
HEALTHCHECK --interval=60s --timeout=5s --start-period=10m --start-interval=5s --retries=1 \
  CMD ["db-backup", "health"]
ENTRYPOINT ["db-backup"]
