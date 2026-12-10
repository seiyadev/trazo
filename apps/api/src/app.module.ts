import { type DynamicModule, Module, type OnApplicationShutdown } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ROOM_TOKEN_HEADER, SHARE_TOKEN_HEADER } from "@trazo/shared";
import { LoggerModule } from "nestjs-pino";
import { AccountController } from "./account/account.controller.js";
import type { Auth } from "./auth/auth.js";
import { SessionGuard } from "./auth/session.guard.js";
import type { Env } from "./config/env.js";
import { APP_VERSION, AUTH, BACKUP_STORAGE, DATABASE, ENV, STORAGE } from "./config/tokens.js";
import type { DatabaseHandle } from "./db/database.js";
import type { InstanceLock } from "./db/instance-lock.js";
import { HealthController } from "./health/health.controller.js";
import { BackupsController } from "./backups/backups.controller.js";
import { BackupsService } from "./backups/backups.service.js";
import { FilesController } from "./files/files.controller.js";
import { RoomHub } from "./rooms/room-hub.js";
import { PublicRoomsController, RoomsController } from "./rooms/rooms.controller.js";
import { RoomsService } from "./rooms/rooms.service.js";
import { RoomsGateway } from "./rooms/rooms.gateway.js";
import { SyncGateway } from "./rooms/sync.gateway.js";
import { PublicShareController, ShareController } from "./share/share.controller.js";
import { ShareService } from "./share/share.service.js";
import { FilesService } from "./files/files.service.js";
import { ApiExceptionFilter } from "./http/api-exception.filter.js";
import { MemoryStorageController } from "./storage/memory-storage.controller.js";
import type { Storages } from "./storage/create-storages.js";
import { MaintenanceService } from "./sync/maintenance.service.js";
import { SyncController } from "./sync/sync.controller.js";
import { SyncEvents } from "./sync/sync-events.js";
import { SyncService } from "./sync/sync.service.js";
import { readAppVersion } from "./version.js";

const HEALTH_PATH = "/api/health";
const MINUTE_MS = 60_000;

/** Cabeceras con credenciales: nunca deben llegar a los logs. */
const REDACTED_PATHS = [
  "req.headers.cookie",
  "req.headers.authorization",
  `req.headers["${SHARE_TOKEN_HEADER}"]`,
  `req.headers["${ROOM_TOKEN_HEADER}"]`,
  'res.headers["set-cookie"]',
];

export interface AppDependencies {
  env: Env;
  database: DatabaseHandle;
  auth: Auth;
  storages: Storages;
  /** El candado de instancia única (main.ts); las pruebas no lo usan. */
  instanceLock?: InstanceLock;
}

/**
 * Cierra el pool de Postgres cuando Nest se apaga (SIGTERM o `app.close()` en pruebas) y suelta
 * el candado de instancia al final, cuando ya nada escribe.
 */
class DatabaseCloser implements OnApplicationShutdown {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly instanceLock?: InstanceLock,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await this.database.close();
    await this.instanceLock?.release();
  }
}

@Module({})
export class AppModule {
  static forRoot({ env, database, auth, storages, instanceLock }: AppDependencies): DynamicModule {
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
        ThrottlerModule.forRoot([{ ttl: MINUTE_MS, limit: env.RATE_LIMIT_PER_MINUTE }]),
      ],
      controllers: [HealthController, AccountController, SyncController, FilesController, BackupsController, ShareController, PublicShareController, RoomsController, PublicRoomsController, MemoryStorageController],
      providers: [
        { provide: ENV, useValue: env },
        { provide: DATABASE, useValue: database.db },
        { provide: DatabaseCloser, useValue: new DatabaseCloser(database, instanceLock) },
        { provide: AUTH, useValue: auth },
        { provide: STORAGE, useValue: storages.files },
        { provide: BACKUP_STORAGE, useValue: storages.backups },
        { provide: APP_VERSION, useValue: readAppVersion() },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
        SessionGuard,
        SyncEvents,
        SyncService,
        FilesService,
        BackupsService,
        ShareService,
        RoomHub,
        RoomsService,
        RoomsGateway,
        SyncGateway,
        MaintenanceService,
      ],
      exports: [ENV, DATABASE, AUTH, SessionGuard],
    };
  }
}
