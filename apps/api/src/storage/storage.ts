/** Lo que la API necesita de un almacén de objetos; S3 (R2, RustFS) o memoria en pruebas. */
export interface PresignedUpload {
  url: string;
  /** Cabeceras que el navegador debe mandar tal cual (van firmadas). */
  headers: Record<string, string>;
}

export interface ObjectStorage {
  presignUpload(key: string, mimeType: string, size: number): Promise<PresignedUpload>;
  presignDownload(key: string): Promise<string>;
  /** Tamaño del objeto, o null si no existe. */
  sizeOf(key: string): Promise<number | null>;
  put(key: string, body: Uint8Array, mimeType: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}

/** Vida de una URL firmada: suficiente para subir 10 MB en una red lenta. */
export const PRESIGN_EXPIRES_SECONDS = 15 * 60;

/** La llave se deriva, no se guarda: `files/<ownerId>/<fileId>`. */
export function fileObjectKey(ownerId: string, fileId: string): string {
  return `files/${encodeURIComponent(ownerId)}/${encodeURIComponent(fileId)}`;
}
