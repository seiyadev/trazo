import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Query, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  boardShareQuerySchema,
  type CreateShareRequest,
  createShareRequestSchema,
  SHARE_TOKEN_HEADER,
  type SharedBoard,
  type ShareLink,
} from "@trazo/shared";
import type { Response } from "express";
import { CurrentUser, SessionGuard, type SessionUser } from "../auth/session.guard.js";
import { ZodValidationPipe } from "../http/zod-validation.pipe.js";
import { ShareService } from "./share.service.js";

const MINUTE_MS = 60_000;
/** Público y sin sesión: más estricto que el límite general (un visor sondea cada 30 s). */
const PUBLIC_PER_MINUTE = 120;
const HTTP_NOT_MODIFIED = 304;

@Controller("shares")
@UseGuards(SessionGuard)
export class ShareController {
  constructor(private readonly shareService: ShareService) {}

  @Get()
  async forBoard(
    @CurrentUser() user: SessionUser,
    @Query(new ZodValidationPipe(boardShareQuerySchema)) query: { boardId: string },
  ): Promise<{ share: ShareLink | null }> {
    return { share: await this.shareService.forBoard(user.id, query.boardId) };
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createShareRequestSchema)) body: CreateShareRequest,
  ): Promise<ShareLink> {
    return this.shareService.create(user.id, body.boardId);
  }

  @Delete(":id")
  @HttpCode(204)
  revoke(@CurrentUser() user: SessionUser, @Param("id") id: string): Promise<void> {
    return this.shareService.revoke(user.id, id);
  }
}

/** Lo que abre quien recibe el enlace: sin cuenta, con el token en la cabecera. */
@Controller("public/shares")
@Throttle({ default: { limit: PUBLIC_PER_MINUTE, ttl: MINUTE_MS } })
export class PublicShareController {
  constructor(private readonly shareService: ShareService) {}

  @Get(":id")
  async read(
    @Param("id") id: string,
    @Headers(SHARE_TOKEN_HEADER) token: string | undefined,
    @Headers("if-none-match") ifNoneMatch: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const { share, etag } = await this.shareService.etag(id, token);
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "private, no-cache");
    if (ifNoneMatch === etag) {
      res.status(HTTP_NOT_MODIFIED).end();
      return;
    }
    const board: SharedBoard = await this.shareService.read(share);
    res.json(board);
  }

  @Get(":id/files/:fileId")
  async file(
    @Param("id") id: string,
    @Param("fileId") fileId: string,
    @Headers(SHARE_TOKEN_HEADER) token: string | undefined,
  ): Promise<{ url: string }> {
    return { url: await this.shareService.fileUrl(id, token, fileId) };
  }
}
