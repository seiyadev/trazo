import {
  boardRoomResponseSchema,
  fileCommitResponseSchema,
  fileUploadResponseSchema,
  ROOM_TOKEN_HEADER,
  type RoomLink,
  roomLinkSchema,
  sharedFileResponseSchema,
} from "@trazo/shared";
import { z } from "zod";

import { apiFetch } from "@/lib/api/client";
import { AppError } from "@/lib/errors";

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

export async function closeRoom(id: string): Promise<void> {
  await apiFetch(`/rooms/${encodeURIComponent(id)}`, { method: "DELETE", schema: z.undefined(), notFound: "room/not-found" }).catch(
    (error: unknown) => {
      if (!(error instanceof AppError && error.code === "room/not-found")) throw error;
    },
  );
}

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

/** Sube una imagen agregada en la sala (queda como del dueño del tablero). */
export async function uploadRoomFile(room: RoomAccess, id: string, blob: Blob): Promise<void> {
  const upload = await apiFetch(roomPath(room, "/files/upload-url"), {
    method: "POST",
    body: { id, mimeType: blob.type, size: blob.size },
    schema: fileUploadResponseSchema,
    headers: tokenHeader(room),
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
  });
}
