import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX, AUTH_BASE_PATH } from "@trazo/shared";
import { toNodeHandler } from "better-auth/node";
import type { Express } from "express";
import { Logger } from "nestjs-pino";
import { AppModule, type AppDependencies } from "./app.module.js";
import { jsonBody, requireAppOrigin } from "./http/middleware.js";
import { TRUSTED_PROXY_RANGES } from "./http/trusted-proxies.js";
import { SocketIoAdapter } from "./rooms/socket-io.adapter.js";

/** Holgado para un push de sincronización (la web parte los suyos en lotes de ≤ 5 MB). */
export const JSON_BODY_LIMIT_BYTES = 6 * 1024 * 1024;

/** Arma la app sin escuchar: main.ts la levanta y las pruebas la usan con supertest. */
export async function createApp(deps: AppDependencies): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(deps), {
    bufferLogs: true,
    // better-auth lee el cuerpo crudo: el parser JSON va después de montar su handler.
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  // Confiar solo en los saltos de Docker hace que `req.ip` sea el cliente real para el rate limit.
  app.set("trust proxy", TRUSTED_PROXY_RANGES);
  // Ruta y no `app.use`: montado, Express mueve la ruta a `req.baseUrl` y better-call rearma la
  // URL sin el query, así el callback de OAuth perdería `state`.
  const express: Express = app.getHttpAdapter().getInstance();
  express.all(`${AUTH_BASE_PATH}/*splat`, toNodeHandler(deps.auth));
  app.use(`/${API_PREFIX}`, requireAppOrigin(deps.env.APP_ORIGIN));
  app.use(jsonBody(JSON_BODY_LIMIT_BYTES));
  app.setGlobalPrefix(API_PREFIX);
  app.useWebSocketAdapter(new SocketIoAdapter(app, deps.env.APP_ORIGIN));
  // Coolify y Docker paran el contenedor con SIGTERM: cerrar ordenadamente las conexiones.
  app.enableShutdownHooks();
  return app;
}
