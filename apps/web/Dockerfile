# syntax=docker/dockerfile:1
# Contexto: raíz del monorepo (ver compose.yml).

FROM node:24-slim AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
RUN corepack enable
WORKDIR /repo
# Primero los manifiestos: la capa de dependencias solo se rehace cuando cambian.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "@trazo/web..."
COPY packages/shared packages/shared
COPY apps/web apps/web
# El build descarga las fuentes de marca de Fontshare (--strict): necesita red.
RUN pnpm --filter @trazo/web build

FROM caddy:2-alpine
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
# Solo Caddy y la app: la API tiene su propio healthcheck.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=2s --retries=3 \
  CMD ["wget", "-q", "--spider", "http://127.0.0.1/"]
