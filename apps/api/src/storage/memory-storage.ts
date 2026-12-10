import { createHmac, timingSafeEqual } from "node:crypto";
import { API_PREFIX } from "@trazo/shared";
import type { ObjectStorage, PresignedUpload } from "./storage.js";

/** Ruta que sirve los objetos en memoria (solo existe con este almacén: pruebas y e2e). */
export const MEMORY_STORAGE_PATH = `/${API_PREFIX}/storage-memory`;

interface StoredObject {
  body: Uint8Array;
  mimeType: string;
}

/**
 * Almacén en memoria con "URLs firmadas" de verdad (HMAC con caducidad), servidas por la
 * propia API. Mantiene el flujo del cliente idéntico al de S3 sin levantar un servidor S3.
 */
export class MemoryStorage implements ObjectStorage {
  private readonly objects = new Map<string, StoredObject>();

  constructor(
    private readonly secret: string,
    private readonly origin: string,
  ) {}

  async presignUpload(key: string, mimeType: string, size: number): Promise<PresignedUpload> {
    return { url: this.sign("PUT", key, size), headers: { "Content-Type": mimeType } };
  }

  async presignDownload(key: string): Promise<string> {
    return this.sign("GET", key, 0);
  }

  async sizeOf(key: string): Promise<number | null> {
    return this.objects.get(key)?.body.byteLength ?? null;
  }

  async put(key: string, body: Uint8Array, mimeType: string): Promise<void> {
    this.objects.set(key, { body, mimeType });
  }

  async get(key: string): Promise<Uint8Array | null> {
    return this.objects.get(key)?.body ?? null;
  }

  getWithType(key: string): StoredObject | null {
    return this.objects.get(key) ?? null;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  /** Verifica una URL firmada; devuelve la llave y el tamaño permitido, o null. */
  verify(method: "GET" | "PUT", key: string, size: number, expires: number, signature: string): boolean {
    if (!Number.isFinite(expires) || expires < Date.now()) return false;
    const expected = Buffer.from(this.signature(method, key, size, expires));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private sign(method: "GET" | "PUT", key: string, size: number): string {
    const expires = Date.now() + 15 * 60 * 1000;
    const params = new URLSearchParams({ key, size: String(size), expires: String(expires) });
    params.set("signature", this.signature(method, key, size, expires));
    return `${this.origin}${MEMORY_STORAGE_PATH}?${params}`;
  }

  private signature(method: string, key: string, size: number, expires: number): string {
    return createHmac("sha256", this.secret).update(`${method}\n${key}\n${size}\n${expires}`).digest("hex");
  }
}
