import { MEMORY_STORAGE, type Env } from "../config/env.js";
import { MemoryStorage } from "./memory-storage.js";
import { S3Storage } from "./s3-storage.js";
import type { ObjectStorage } from "./storage.js";

export interface Storages {
  /** Imágenes de los tableros. */
  files: ObjectStorage;
  /** Respaldos semanales por usuario. */
  backups: ObjectStorage;
}

/**
 * S3 (RustFS en local, R2 en producción), un bucket por uso. Sin endpoint (pruebas, e2e) todo
 * vive en un mismo almacén en memoria: las llaves (`files/`, `backups/`) no se pisan.
 */
export function createStorages(env: Env): Storages {
  if (!env.S3_ENDPOINT || env.S3_ENDPOINT === MEMORY_STORAGE) {
    const memory = new MemoryStorage(env.BETTER_AUTH_SECRET, env.APP_ORIGIN);
    return { files: memory, backups: memory };
  }
  const s3 = (bucket: string) =>
    new S3Storage({
      endpoint: env.S3_ENDPOINT,
      publicEndpoint: env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      bucket,
    });
  return { files: s3(env.S3_BUCKET_FILES), backups: s3(env.S3_BUCKET_BACKUPS) };
}
