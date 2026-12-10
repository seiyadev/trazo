import { Controller, ForbiddenException, Get, Inject, NotFoundException, Put, Query, Req, Res } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { STORAGE } from "../config/tokens.js";
import { MemoryStorage } from "./memory-storage.js";
import type { ObjectStorage } from "./storage.js";

interface SignedQuery {
  key: string;
  size: string;
  expires: string;
  signature: string;
  name?: string;
}

async function readBody(req: Request): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return new Uint8Array(Buffer.concat(chunks));
}

/** Imita las URLs firmadas de S3 para el almacén en memoria (solo pruebas y e2e). */
@Controller("storage-memory")
@SkipThrottle()
export class MemoryStorageController {
  constructor(@Inject(STORAGE) private readonly storage: ObjectStorage) {}

  @Put()
  async put(@Query() query: SignedQuery, @Req() req: Request, @Res() res: Response): Promise<void> {
    const storage = this.memory();
    const size = Number(query.size);
    if (!storage.verify("PUT", query.key, size, Number(query.expires), query.signature)) throw new ForbiddenException();
    const body = await readBody(req);
    if (body.byteLength !== size) throw new ForbiddenException();
    await storage.put(query.key, body, req.headers["content-type"] ?? "application/octet-stream");
    res.status(200).end();
  }

  @Get()
  async get(@Query() query: SignedQuery, @Res() res: Response): Promise<void> {
    const storage = this.memory();
    if (!storage.verify("GET", query.key, 0, Number(query.expires), query.signature, query.name)) throw new ForbiddenException();
    const object = storage.getWithType(query.key);
    if (!object) throw new NotFoundException();
    if (query.name) res.attachment(query.name);
    res.type(object.mimeType).send(Buffer.from(object.body));
  }

  private memory(): MemoryStorage {
    if (!(this.storage instanceof MemoryStorage)) throw new NotFoundException();
    return this.storage;
  }
}
