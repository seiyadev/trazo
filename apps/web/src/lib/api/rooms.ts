import {
  boardRoomResponseSchema,
  fileCommitResponseSchema,
  fileUploadResponseSchema,
  ROOM_TOKEN_HEADER,
  type RoomLink,
  roomLinkSchema,
  type RoomSettings,
  sharedFileResponseSchema,
} from "@trazo/shared";
import { z } from "zod";

import { apiFetch } from "@/lib/api/client";
import { AppError, type AppErrorCode } from "@/lib/errors";

export interface RoomAccess {
  id: string;
  token: string;
}

export async function getBoardRoom(boardId: string): Promise<RoomLink | null> {
  return (await apiFetch(`/rooms?${new URLSearchParams({ boardId })}`, { schema: boardRoomResponseSchema })).room;
}

export function createBoardRoom(boardId: string): Promise<RoomLink> {
  return apiFetch("/rooms", { method: "POST", body: { boardId }, schema: roomLinkSchema, notFound: "share/board-not-synced" });
}

/** Ajustes de la sala (p. ej. imágenes de invitados); la sala abierta se entera al momento. */
export function updateRoom(id: string, settings: RoomSettings): Promise<RoomLink> {
  return apiFetch(`/rooms/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: settings,
    schema: roomLinkSchema,
    notFound: "room/not-found",
  });
}

export async function closeRoom(id: string): Promise<void> {
  await apiFetch(`/rooms/${encodeURIComponent(id)}`, { method: "DELETE", schema: z.undefined(), notFound: "room/not-found" }).catch(
    (error: unknown) => {
      if (!(error instanceof AppError && error.code === "room/not-found")) throw error;
    },
  );
}

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_PAYLOAD_TOO_LARGE = 413;

/** Rechazos de una imagen de invitado: apagadas por el dueño, cuota llena o formato/tamaño. */
const GUEST_UPLOAD_ERRORS: Partial<Record<number, AppErrorCode>> = {
  [HTTP_BAD_REQUEST]: "room/image-unsupported",
  [HTTP_FORBIDDEN]: "room/images-off",
  [HTTP_PAYLOAD_TOO_LARGE]: "room/images-quota",
};

const roomPath = (room: RoomAccess, rest: string) => `/public/rooms/${encodeURIComponent(room.id)}${rest}`;
const tokenHeader = (room: RoomAccess) => ({ [ROOM_TOKEN_HEADER]: room.token });

/** Bytes de una imagen de la sala; `null` si aún no está (quien la agregó no terminó de subirla). */
export async function fetchRoomFile(room: RoomAccess, fileId: string): Promise<Blob | null> {
  const { url } = await apiFetch(roomPath(room, `/files/${encodeURIComponent(fileId)}`), {
    schema: sharedFileResponseSchema,
    headers: tokenHeader(room),
    notFound: "room/not-found",
  }).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "room/not-found") return { url: null };
    throw error;
  });
  if (!url) return null;
  const response = await fetch(url, { credentials: "omit" }).catch((cause: unknown) => {
    throw new AppError("server/unavailable", { cause });
  });
  if (!response.ok) throw new AppError("server/unavailable");
  return response.blob();
}

/** Sube una imagen que un invitado agregó en la sala (queda como del dueño del tablero). */
export async function uploadRoomFile(room: RoomAccess, id: string, blob: Blob): Promise<void> {
  const upload = await apiFetch(roomPath(room, "/files/upload-url"), {
    method: "POST",
    body: { id, mimeType: blob.type, size: blob.size },
    schema: fileUploadResponseSchema,
    headers: tokenHeader(room),
    statusErrors: GUEST_UPLOAD_ERRORS,
  });
  if (upload.exists) return;
  const put = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: blob, credentials: "omit" }).catch(
    (cause: unknown) => {
      throw new AppError("server/unavailable", { cause });
    },
  );
  if (!put.ok) throw new AppError("server/rejected");
  await apiFetch(roomPath(room, `/files/${encodeURIComponent(id)}/commit`), {
    method: "POST",
    schema: fileCommitResponseSchema,
    headers: tokenHeader(room),
    statusErrors: GUEST_UPLOAD_ERRORS,
  });
}
