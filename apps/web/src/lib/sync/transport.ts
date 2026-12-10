import {
  type FileUploadRequest,
  type FileUploadResponse,
  fileCommitResponseSchema,
  fileUploadResponseSchema,
  type PullResponse,
  pullResponseSchema,
  type PushRequest,
  type PushResponse,
  pushResponseSchema,
} from "@trazo/shared";

import { apiFetch, errorCodeFor } from "@/lib/api/client";
import { AppError } from "@/lib/errors";

export interface PushOptions {
  /** Sobrevive al cierre de la página (el último push antes de ocultarse). */
  keepalive?: boolean;
}

/** Lo que el motor necesita de la red: inyectable para probarlo sin servidor. */
export interface SyncTransport {
  push(body: PushRequest, options?: PushOptions): Promise<PushResponse>;
  pull(query: { epoch: string | null; since: number }): Promise<PullResponse>;
  requestUpload(request: FileUploadRequest): Promise<FileUploadResponse>;
  putObject(url: string, headers: Record<string, string>, data: ArrayBuffer): Promise<void>;
  commitFile(id: string): Promise<void>;
  /** `null` si el servidor aún no la tiene (otro dispositivo no terminó de subirla). */
  downloadFile(id: string): Promise<{ mimeType: string; data: ArrayBuffer } | null>;
}

const HTTP_NOT_FOUND = 404;

async function networkFetch(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (cause) {
    throw new AppError(navigator.onLine === false ? "network/offline" : "server/unavailable", { cause });
  }
}

export const apiTransport: SyncTransport = {
  push: (body, options) =>
    apiFetch("/sync/push", { method: "POST", body, schema: pushResponseSchema, keepalive: options?.keepalive }),
  pull: ({ epoch, since }) => {
    const query = new URLSearchParams({ since: String(since) });
    if (epoch) query.set("epoch", epoch);
    return apiFetch(`/sync/pull?${query}`, { schema: pullResponseSchema });
  },
  requestUpload: (request) =>
    apiFetch("/files/upload-url", { method: "POST", body: request, schema: fileUploadResponseSchema }),
  async putObject(url, headers, data) {
    // URL firmada (S3/R2 u otro origen): sin cookies.
    const response = await networkFetch(url, { method: "PUT", headers, body: data, credentials: "omit" });
    if (!response.ok) throw new AppError("server/rejected");
  },
  async commitFile(id) {
    await apiFetch(`/files/${encodeURIComponent(id)}/commit`, { method: "POST", schema: fileCommitResponseSchema });
  },
  async downloadFile(id) {
    // La API responde 302 a una URL firmada; fetch sigue la redirección.
    const response = await networkFetch(`/api/files/${encodeURIComponent(id)}`, { credentials: "same-origin" });
    if (response.status === HTTP_NOT_FOUND) return null;
    if (!response.ok) throw new AppError(await errorCodeFor(response));
    const mimeType = response.headers.get("Content-Type")?.split(";")[0] || "application/octet-stream";
    return { mimeType, data: await response.arrayBuffer() };
  },
};
