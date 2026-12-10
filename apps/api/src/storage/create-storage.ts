import { MEMORY_STORAGE, type Env } from "../config/env.js";
import { MemoryStorage } from "./memory-storage.js";
import { S3Storage } from "./s3-storage.js";
import type { ObjectStorage } from "./storage.js";

/** S3 (RustFS en local, R2 en producción) o memoria cuando no hay endpoint (pruebas, e2e). */
export function createStorage(env: Env): ObjectStorage {
  if (!env.S3_ENDPOINT || env.S3_ENDPOINT === MEMORY_STORAGE) {
    return new MemoryStorage(env.BETTER_AUTH_SECRET, env.APP_ORIGIN);
  }
  return new S3Storage({
    endpoint: env.S3_ENDPOINT,
    publicEndpoint: env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    bucket: env.S3_BUCKET_FILES,
  });
}
