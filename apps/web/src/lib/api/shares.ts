import {
  boardShareResponseSchema,
  SHARE_TOKEN_HEADER,
  type SharedBoard,
  sharedBoardSchema,
  sharedFileResponseSchema,
  type ShareLink,
  shareLinkSchema,
} from "@trazo/shared";
import { z } from "zod";

import { apiFetch, errorCodeFor, sendRaw } from "@/lib/api/client";
import { AppError } from "@/lib/errors";

const HTTP_NOT_MODIFIED = 304;
const HTTP_NOT_FOUND = 404;

export async function getBoardShare(boardId: string): Promise<ShareLink | null> {
  const query = new URLSearchParams({ boardId });
  return (await apiFetch(`/shares?${query}`, { schema: boardShareResponseSchema })).share;
}

export function createBoardShare(boardId: string): Promise<ShareLink> {
  return apiFetch("/shares", { method: "POST", body: { boardId }, schema: shareLinkSchema, notFound: "share/board-not-synced" });
}

export async function revokeShare(id: string): Promise<void> {
  // 204 sin cuerpo; si ya estaba revocado (404), el resultado es el mismo.
  await apiFetch(`/shares/${encodeURIComponent(id)}`, { method: "DELETE", schema: z.undefined(), notFound: "share/not-found" }).catch(
    (error: unknown) => {
      if (!(error instanceof AppError && error.code === "share/not-found")) throw error;
    },
  );
}

export type SharedBoardResult = { changed: false } | { changed: true; board: SharedBoard; etag: string | null };

/** Lee el tablero compartido; con `etag`, responde `changed: false` si no hubo cambios. */
export async function fetchSharedBoard(id: string, token: string, etag: string | null): Promise<SharedBoardResult> {
  const headers: Record<string, string> = { [SHARE_TOKEN_HEADER]: token };
  if (etag) headers["If-None-Match"] = etag;
  const response = await sendRaw(`/public/shares/${encodeURIComponent(id)}`, { headers });
  if (response.status === HTTP_NOT_MODIFIED) return { changed: false };
  if (response.status === HTTP_NOT_FOUND) throw new AppError("share/not-found");
  if (!response.ok) throw new AppError(await errorCodeFor(response));
  const parsed = sharedBoardSchema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) throw new AppError("server/rejected");
  return { changed: true, board: parsed.data, etag: response.headers.get("ETag") };
}

/** Bytes de una imagen del tablero compartido (URL firmada del almacén, sin cookies ni token). */
export async function fetchSharedFile(id: string, token: string, fileId: string): Promise<Blob> {
  const response = await sendRaw(`/public/shares/${encodeURIComponent(id)}/files/${encodeURIComponent(fileId)}`, {
    headers: { [SHARE_TOKEN_HEADER]: token },
  });
  if (!response.ok) throw new AppError(await errorCodeFor(response));
  const { url } = sharedFileResponseSchema.parse(await response.json());
  const file = await fetch(url).catch((error: unknown) => {
    throw new AppError("server/unavailable", { cause: error });
  });
  if (!file.ok) throw new AppError("server/unavailable");
  return file.blob();
}
