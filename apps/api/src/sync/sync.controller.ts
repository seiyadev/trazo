import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import {
  type PullQuery,
  pullQuerySchema,
  type PullResponse,
  type PushRequest,
  pushRequestSchema,
  type PushResponse,
} from "@trazo/shared";
import { CurrentUser, SessionGuard, type SessionUser } from "../auth/session.guard.js";
import { ZodValidationPipe } from "../http/zod-validation.pipe.js";
import { SyncService } from "./sync.service.js";

@Controller("sync")
@UseGuards(SessionGuard)
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post("push")
  @HttpCode(200)
  push(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(pushRequestSchema)) body: PushRequest,
  ): Promise<PushResponse> {
    return this.syncService.push(user.id, body);
  }

  @Get("pull")
  pull(@CurrentUser() user: SessionUser, @Query(new ZodValidationPipe(pullQuerySchema)) query: PullQuery): Promise<PullResponse> {
    return this.syncService.pull(user.id, query);
  }
}
