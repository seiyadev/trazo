import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { API_PREFIX } from "@trazo/shared";
import { Logger } from "nestjs-pino";
import { AppModule } from "./app.module.js";
import type { Env } from "./config/env.js";

/** Arma la app sin escuchar: main.ts la levanta y las pruebas la usan con supertest. */
export async function createApp(env: Env): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);
  // Coolify y Docker paran el contenedor con SIGTERM: cerrar ordenadamente las conexiones.
  app.enableShutdownHooks();
  return app;
}
