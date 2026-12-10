import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Query, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  boardRoomQuerySchema,
  type CreateRoomRequest,
  createRoomRequestSchema,
  type FileUploadRequest,
  fileUploadRequestSchema,
  type FileUploadResponse,
  ROOM_TOKEN_HEADER,
  type RoomLink,
} from "@trazo/shared";
import { CurrentUser, SessionGuard, type SessionUser } from "../auth/session.guard.js";
import { FilesService } from "../files/files.service.js";
import { ZodValidationPipe } from "../http/zod-validation.pipe.js";
import { RoomsService } from "./rooms.service.js";

const MINUTE_MS = 60_000;
/** Imágenes de invitados: sin sesión, con el token de la sala. */
const PUBLIC_PER_MINUTE = 120;

@Controller("rooms")
@UseGuards(SessionGuard)
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  async forBoard(
    @CurrentUser() user: SessionUser,
    @Query(new ZodValidationPipe(boardRoomQuerySchema)) query: { boardId: string },
  ): Promise<{ room: RoomLink | null }> {
    return { room: await this.roomsService.forBoard(user.id, query.boardId) };
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createRoomRequestSchema)) body: CreateRoomRequest,
  ): Promise<RoomLink> {
    return this.roomsService.create(user.id, body.boardId);
  }

  @Delete(":id")
  @HttpCode(204)
  revoke(@CurrentUser() user: SessionUser, @Param("id") id: string): Promise<void> {
    return this.roomsService.revoke(user.id, id);
  }
}

/** Imágenes dentro de una sala: se guardan como del dueño (los invitados no tienen cuenta). */
@Controller("public/rooms")
@Throttle({ default: { limit: PUBLIC_PER_MINUTE, ttl: MINUTE_MS } })
export class PublicRoomsController {
  constructor(
    private readonly roomsService: RoomsService,
    private readonly files: FilesService,
  ) {}

  @Get(":id/files/:fileId")
  async file(
    @Param("id") id: string,
    @Param("fileId") fileId: string,
    @Headers(ROOM_TOKEN_HEADER) token: string | undefined,
  ): Promise<{ url: string }> {
    const room = await this.roomsService.resolveOrThrow(id, token);
    return { url: await this.roomsService.fileUrl(room, fileId) };
  }

  @Post(":id/files/upload-url")
  @HttpCode(200)
  async uploadUrl(
    @Param("id") id: string,
    @Headers(ROOM_TOKEN_HEADER) token: string | undefined,
    @Body(new ZodValidationPipe(fileUploadRequestSchema)) body: FileUploadRequest,
  ): Promise<FileUploadResponse> {
    const room = await this.roomsService.resolveOrThrow(id, token);
    return this.files.uploadUrl(room.ownerId, body);
  }

  @Post(":id/files/:fileId/commit")
  @HttpCode(200)
  async commit(
    @Param("id") id: string,
    @Param("fileId") fileId: string,
    @Headers(ROOM_TOKEN_HEADER) token: string | undefined,
  ): Promise<{ ok: true }> {
    const room = await this.roomsService.resolveOrThrow(id, token);
    await this.files.commit(room.ownerId, fileId);
    return { ok: true };
  }
}
