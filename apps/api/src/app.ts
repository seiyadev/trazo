import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX, AUTH_BASE_PATH } from "@trazo/shared";
import { toNodeHandler } from "better-auth/node";
import { Logger } from "nestjs-pino";
import { AppModule, type AppDependencies } from "./app.module.js";
import { jsonBody, requireAppOrigin } from "./http/middleware.js";
import { SocketIoAdapter } from "./rooms/socket-io.adapter.js";

/** Holgado para un push de sincronización (la web parte los suyos en lotes de ≤ 5 MB). */
export const JSON_BODY_LIMIT_BYTES = 6 * 1024 * 1024;

/**
 * Caddy (y Traefik en el VPS) viven en redes privadas de Docker: confiar solo en esos saltos
 * hace que `req.ip` sea la IP real del cliente para el rate limit.
 */
const TRUSTED_PROXIES = "loopback, linklocal, uniquelocal";

/** Arma la app sin escuchar: main.ts la levanta y las pruebas la usan con supertest. */
export async function createApp(deps: AppDependencies): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(deps), {
    bufferLogs: true,
    // better-auth lee el cuerpo crudo: el parser JSON va después de montar su handler.
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  app.set("trust proxy", TRUSTED_PROXIES);
  app.use(`${AUTH_BASE_PATH}/{*path}`, toNodeHandler(deps.auth));
  app.use(`/${API_PREFIX}`, requireAppOrigin(deps.env.APP_ORIGIN));
  app.use(jsonBody(JSON_BODY_LIMIT_BYTES));
  app.setGlobalPrefix(API_PREFIX);
  app.useWebSocketAdapter(new SocketIoAdapter(app, deps.env.APP_ORIGIN));
  // Coolify y Docker paran el contenedor con SIGTERM: cerrar ordenadamente las conexiones.
  app.enableShutdownHooks();
  return app;
}
