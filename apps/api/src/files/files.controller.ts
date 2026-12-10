import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from "@nestjs/common";
import { type FileUploadRequest, fileUploadRequestSchema, type FileUploadResponse } from "@trazo/shared";
import type { Response } from "express";
import { CurrentUser, SessionGuard, type SessionUser } from "../auth/session.guard.js";
import { ZodValidationPipe } from "../http/zod-validation.pipe.js";
import { FilesService } from "./files.service.js";

@Controller("files")
@UseGuards(SessionGuard)
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post("upload-url")
  @HttpCode(200)
  uploadUrl(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(fileUploadRequestSchema)) body: FileUploadRequest,
  ): Promise<FileUploadResponse> {
    return this.filesService.uploadUrl(user.id, body);
  }

  @Post(":id/commit")
  @HttpCode(200)
  async commit(@CurrentUser() user: SessionUser, @Param("id") id: string): Promise<{ ok: true }> {
    await this.filesService.commit(user.id, id);
    return { ok: true };
  }

  /** Redirige a una URL firmada de corta vida: los bytes no pasan por la API. */
  @Get(":id")
  async download(@CurrentUser() user: SessionUser, @Param("id") id: string, @Res() res: Response): Promise<void> {
    res.redirect(302, await this.filesService.downloadUrl(user.id, id));
  }
}
