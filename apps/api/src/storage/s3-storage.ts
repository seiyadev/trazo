import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PRESIGN_EXPIRES_SECONDS, type ObjectStorage, type PresignedUpload } from "./storage.js";

export interface S3StorageConfig {
  endpoint: string;
  publicEndpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

const NOT_FOUND_STATUS = 404;

/**
 * Dos clientes: uno habla con S3 por la red interna y otro firma URLs con el endpoint que
 * ve el navegador. En R2 ambos endpoints son el mismo.
 */
export class S3Storage implements ObjectStorage {
  private readonly internal: S3Client;
  private readonly signer: S3Client;

  constructor(private readonly config: S3StorageConfig) {
    const credentials = { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey };
    const base = {
      region: config.region,
      credentials,
      // path-style: RustFS lo exige y R2 lo acepta; evita buckets como subdominios.
      forcePathStyle: true,
      // Por omisión el SDK firma un CRC32 del cuerpo vacío en las URLs de subida, y R2 rechaza
      // los bytes reales del navegador. Solo se calculan cuando la operación lo exige.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    } as const;
    this.internal = new S3Client({ ...base, endpoint: config.endpoint });
    this.signer = new S3Client({ ...base, endpoint: config.publicEndpoint });
  }

  async presignUpload(key: string, mimeType: string, size: number): Promise<PresignedUpload> {
    const command = new PutObjectCommand({ Bucket: this.config.bucket, Key: key, ContentType: mimeType, ContentLength: size });
    const url = await getSignedUrl(this.signer, command, {
      expiresIn: PRESIGN_EXPIRES_SECONDS,
      // Tipo y tamaño firmados: el navegador no puede subir otra cosa con esta URL.
      signableHeaders: new Set(["content-type", "content-length"]),
    });
    return { url, headers: { "Content-Type": mimeType } };
  }

  presignDownload(key: string, fileName?: string): Promise<string> {
    const disposition = fileName ? `attachment; filename="${fileName}"` : undefined;
    const command = new GetObjectCommand({ Bucket: this.config.bucket, Key: key, ResponseContentDisposition: disposition });
    return getSignedUrl(this.signer, command, { expiresIn: PRESIGN_EXPIRES_SECONDS });
  }

  async sizeOf(key: string): Promise<number | null> {
    try {
      const head = await this.internal.send(new HeadObjectCommand({ Bucket: this.config.bucket, Key: key }));
      return head.ContentLength ?? 0;
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === NOT_FOUND_STATUS) return null;
      throw error;
    }
  }

  async put(key: string, body: Uint8Array, mimeType: string): Promise<void> {
    await this.internal.send(new PutObjectCommand({ Bucket: this.config.bucket, Key: key, Body: body, ContentType: mimeType }));
  }

  async get(key: string): Promise<Uint8Array | null> {
    try {
      const object = await this.internal.send(new GetObjectCommand({ Bucket: this.config.bucket, Key: key }));
      return object.Body ? await object.Body.transformToByteArray() : null;
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === NOT_FOUND_STATUS) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.internal.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }));
  }
}
