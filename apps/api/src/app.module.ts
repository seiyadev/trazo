import { type DynamicModule, Module } from "@nestjs/common";
import { LoggerModule } from "nestjs-pino";
import type { Env } from "./config/env.js";
import { APP_VERSION, ENV } from "./config/tokens.js";
import { HealthController } from "./health/health.controller.js";
import { readAppVersion } from "./version.js";

const HEALTH_PATH = "/api/health";

/** Cabeceras con credenciales: nunca deben llegar a los logs. */
const REDACTED_PATHS = ["req.headers.cookie", "req.headers.authorization", 'res.headers["set-cookie"]'];

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            redact: REDACTED_PATHS,
            // El healthcheck de Docker llamaría cada pocos segundos y taparía el resto.
            autoLogging: { ignore: (req) => req.url === HEALTH_PATH },
          },
        }),
      ],
      controllers: [HealthController],
      providers: [
        { provide: ENV, useValue: env },
        { provide: APP_VERSION, useValue: readAppVersion() },
      ],
    };
  }
}
