import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { TRASH_RETENTION_DAYS } from "@trazo/shared";
import type { Env } from "../config/env.js";
import { ENV } from "../config/tokens.js";
import { BackupsService } from "../backups/backups.service.js";
import { FilesService } from "../files/files.service.js";
import { SyncService } from "./sync.service.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Trabajos periódicos del servidor: papelera vencida (con hora del servidor, no del cliente)
 * GC de imágenes y respaldos semanales por usuario. El candado de instancia (`db/instance-lock.ts`)
 * garantiza una sola API por base de datos: no hace falta coordinarlos entre réplicas.
 */
@Injectable()
export class MaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MaintenanceService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly sync: SyncService,
    private readonly files: FilesService,
    private readonly backups: BackupsService,
  ) {}

  onModuleInit(): void {
    // En pruebas los trabajos se llaman a mano: un timer real haría las pruebas no deterministas.
    if (this.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.run(), HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = Date.now()): Promise<void> {
    try {
      const expired = await this.sync.expireTrash(now, TRASH_RETENTION_DAYS * DAY_MS);
      const collected = await this.files.collectGarbage(now);
      const backedUp = await this.backups.runDue(now);
      if (expired || collected || backedUp) this.logger.log({ expired, collected, backedUp }, "maintenance");
    } catch (error) {
      this.logger.error(error, "maintenance failed");
    }
  }
}
