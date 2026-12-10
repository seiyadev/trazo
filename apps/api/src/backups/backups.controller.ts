import { Controller, Get, HttpCode, Param, Post, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { ServerBackup } from "@trazo/shared";
import type { Response } from "express";
import { CurrentUser, SessionGuard, type SessionUser } from "../auth/session.guard.js";
import { BackupsService } from "./backups.service.js";

const MINUTE_MS = 60_000;
/** Crear un respaldo lee todo lo sincronizado: pocos por minuto bastan. */
const CREATE_PER_MINUTE = 3;

@Controller("backups")
@UseGuards(SessionGuard)
export class BackupsController {
  constructor(private readonly backupsService: BackupsService) {}

  @Get()
  async list(@CurrentUser() user: SessionUser): Promise<{ backups: ServerBackup[] }> {
    return { backups: await this.backupsService.list(user.id) };
  }

  @Post()
  @HttpCode(201)
  @Throttle({ default: { limit: CREATE_PER_MINUTE, ttl: MINUTE_MS } })
  create(@CurrentUser() user: SessionUser): Promise<ServerBackup> {
    return this.backupsService.create(user.id);
  }

  /** Redirige a una URL firmada que baja el zip como adjunto. */
  @Get(":id/download")
  async download(@CurrentUser() user: SessionUser, @Param("id") id: string, @Res() res: Response): Promise<void> {
    res.redirect(302, await this.backupsService.downloadUrl(user.id, id));
  }
}
