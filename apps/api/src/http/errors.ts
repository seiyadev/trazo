import { HttpStatus } from "@nestjs/common";
import type { ApiErrorCode } from "@trazo/shared";
import type { Response } from "express";

const STATUS_CODES: Partial<Record<number, ApiErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: "invalid_request",
  [HttpStatus.UNAUTHORIZED]: "unauthorized",
  [HttpStatus.FORBIDDEN]: "forbidden",
  [HttpStatus.NOT_FOUND]: "not_found",
  [HttpStatus.CONFLICT]: "conflict",
  [HttpStatus.PAYLOAD_TOO_LARGE]: "payload_too_large",
  [HttpStatus.TOO_MANY_REQUESTS]: "rate_limited",
};

/** Traduce un status HTTP al código estable que entiende la web. */
export function errorCodeForStatus(status: number): ApiErrorCode {
  const known = STATUS_CODES[status];
  if (known) return known;
  return status >= HttpStatus.INTERNAL_SERVER_ERROR ? "internal" : "invalid_request";
}

/** Normaliza estados fuera de rango (errores de librerías que no traen uno válido). */
export function errorStatus(error: unknown): number {
  const status = (error as { status?: unknown; statusCode?: unknown } | null)?.status
    ?? (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" && status >= 400 && status < 600 ? status : HttpStatus.INTERNAL_SERVER_ERROR;
}

export function sendApiError(res: Response, status: number): void {
  res.status(status).json({ code: errorCodeForStatus(status) });
}
