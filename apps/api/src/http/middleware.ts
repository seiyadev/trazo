import { HttpStatus } from "@nestjs/common";
import express, { type RequestHandler } from "express";
import { errorStatus, sendApiError } from "./errors.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Defensa CSRF: toda petición que cambia estado debe venir del origen de la app. Los
 * navegadores siempre mandan `Origin` en métodos que no son GET/HEAD, también en el mismo origen.
 */
export function requireAppOrigin(appOrigin: string): RequestHandler {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method) || req.headers.origin === appOrigin) {
      next();
      return;
    }
    sendApiError(res, HttpStatus.FORBIDDEN);
  };
}

/** Parser JSON con límite cuyos errores (cuerpo enorme o malformado) también responden `{ code }`. */
export function jsonBody(limitBytes: number): RequestHandler {
  const parse = express.json({ limit: limitBytes });
  return (req, res, next) => {
    parse(req, res, (error?: unknown) => {
      if (error) {
        sendApiError(res, errorStatus(error));
        return;
      }
      next();
    });
  };
}
