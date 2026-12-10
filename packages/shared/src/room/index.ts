import { z } from "zod";
import { fragmentParam } from "../fragment.js";
import { syncElementSchema } from "../sync/elements.js";

/** Ruta del websocket (Caddy y Vite la pasan a la API). Sirve a las salas y al aviso de sync. */
export const WS_PATH = "/ws";
/** El token de la sala viaja en una cabecera en HTTP y en el mensaje `join` por websocket. */
export const ROOM_TOKEN_HEADER = "x-room-token";
export const ROOM_PATH = "/r/";
const TOKEN_PARAM = "k";

/** Tope por mensaje: una escena grande se manda en varios. */
export const WS_MAX_MESSAGE_BYTES = 1024 * 1024;
/** Elementos por mensaje `elements` (el cliente parte los lotes). */
export const ROOM_MAX_ELEMENTS_PER_MESSAGE = 500;
export const ROOM_MAX_PEERS = 20;
/** Cada cuánto como mucho un cliente manda su puntero. */
export const ROOM_POINTER_INTERVAL_MS = 50;
/** El servidor guarda los cambios de la sala con este retraso (y como mucho cada 5 s). */
export const ROOM_PERSIST_DELAY_MS = 1000;
export const ROOM_PERSIST_MAX_WAIT_MS = 5000;
const NAME_MAX = 40;

/** Códigos de cierre del websocket (rango privado 4000-4999). */
export const WS_CLOSE = {
  invalid: 4400,
  unauthorized: 4401,
  notFound: 4404,
  full: 4409,
  rateLimited: 4429,
  closed: 4410,
} as const;

const colorSchema = z.object({ background: z.string().max(32), stroke: z.string().max(32) });

export const peerSchema = z.object({
  id: z.string(),
  name: z.string().max(NAME_MAX),
  color: colorSchema,
  isOwner: z.boolean(),
});

const pointerSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  tool: z.enum(["pointer", "laser"]),
});

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join"),
    roomId: z.string().min(1).max(64),
    token: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(NAME_MAX),
    color: colorSchema,
  }),
  z.object({ type: z.literal("elements"), elements: z.array(syncElementSchema).max(ROOM_MAX_ELEMENTS_PER_MESSAGE) }),
  z.object({ type: z.literal("pointer"), pointer: pointerSchema, button: z.enum(["up", "down"]) }),
  /** Canal de avisos del sync: la sesión (cookie) dice de quién. */
  z.object({ type: z.literal("sync") }),
]);

export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("snapshot"),
    title: z.string(),
    appState: z.record(z.string(), z.unknown()),
    elements: z.array(syncElementSchema),
    you: peerSchema,
    peers: z.array(peerSchema),
  }),
  z.object({ type: z.literal("elements"), elements: z.array(syncElementSchema) }),
  z.object({ type: z.literal("peers"), peers: z.array(peerSchema) }),
  z.object({ type: z.literal("pointer"), peerId: z.string(), pointer: pointerSchema, button: z.enum(["up", "down"]) }),
  z.object({ type: z.literal("closed"), reason: z.enum(["revoked", "deleted"]) }),
  /** Hay cambios nuevos para esta cuenta: el líder del sync hace pull. */
  z.object({ type: z.literal("poke"), rev: z.number() }),
]);

export const createRoomRequestSchema = z.object({ boardId: z.string().min(1).max(128) });
export const boardRoomQuerySchema = createRoomRequestSchema;
export const roomLinkSchema = z.object({ id: z.string(), token: z.string(), createdAt: z.number() });
export const boardRoomResponseSchema = z.object({ room: roomLinkSchema.nullable() });

export type Peer = z.infer<typeof peerSchema>;
export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type RoomLink = z.infer<typeof roomLinkSchema>;
export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;

/** URL de la sala. El token va en el fragmento: no llega al servidor al abrirla. */
export function roomUrl(origin: string, id: string, token: string): string {
  return `${origin}${ROOM_PATH}${encodeURIComponent(id)}#${TOKEN_PARAM}=${encodeURIComponent(token)}`;
}

/** Token desde `location.hash` (`#k=…`), o null. */
export function roomTokenFromFragment(hash: string): string | null {
  return fragmentParam(hash, TOKEN_PARAM);
}
