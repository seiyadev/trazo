import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import { AUTH } from "../config/tokens.js";
import type { Auth } from "./auth.js";

type SessionResult = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
export type SessionUser = SessionResult["user"];

interface AuthenticatedRequest extends Request {
  trazoSession?: SessionResult;
}

/** Exige una sesión válida de better-auth (cookie del mismo origen); si no, 401 `unauthorized`. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) throw new UnauthorizedException();
    request.trazoSession = session;
    return true;
  }
}

/** Usuario de la sesión que validó SessionGuard. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): SessionUser => {
  const session = context.switchToHttp().getRequest<AuthenticatedRequest>().trazoSession;
  if (!session) throw new UnauthorizedException();
  return session.user;
});
