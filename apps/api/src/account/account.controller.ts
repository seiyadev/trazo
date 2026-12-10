import { Controller, Get, UseGuards } from "@nestjs/common";
import type { Account } from "@trazo/shared";
import { CurrentUser, SessionGuard, type SessionUser } from "../auth/session.guard.js";

@Controller("me")
@UseGuards(SessionGuard)
export class AccountController {
  /** Lo mínimo para pintar la cuenta; lo demás (passkeys, sesiones) lo sirve better-auth. */
  @Get()
  me(@CurrentUser() user: SessionUser): Account {
    return { id: user.id, name: user.name, image: user.image ?? null };
  }
}
