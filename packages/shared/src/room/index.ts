import { z } from "zod";
import { fragmentParam } from "../fragment.js";
import { syncElementSchema } from "../sync/elements.js";

/** Ruta de socket.io (Caddy y Vite la pasan a la API). Sirve a las salas y al aviso de sync. */
export const WS_PATH = "/ws";
/** Espacios de socket.io: salas en vivo (dueño e invitados) y avisos del sync (con sesión). */
export const ROOM_NAMESPACE = "/rooms";
export const SYNC_NAMESPACE = "/sync";
/** El token de la sala viaja en una cabecera en HTTP y en el `auth` del handshake de socket.io. */
export const ROOM_TOKEN_HEADER = "x-room-token";
export const ROOM_PATH = "/r/";
const TOKEN_PARAM = "k";

/** Tope por mensaje (`maxHttpBufferSize`): una escena grande se manda en varios. */
export const WS_MAX_MESSAGE_BYTES = 1024 * 1024;
/** Elementos por mensaje `elements` (el cliente parte los lotes). */
export const ROOM_MAX_ELEMENTS_PER_MESSAGE = 500;
export const ROOM_MAX_PEERS = 20;
/** Cada cuánto como mucho un cliente manda su puntero. */
export const ROOM_POINTER_INTERVAL_MS = 50;
/** Cada cuánto como mucho un cliente manda cambios de la escena (un trazo cambia en cada cuadro). */
export const ROOM_SCENE_INTERVAL_MS = 50;
/** Cada cuánto como mucho un cliente manda su presencia (selección, inactividad). */
export const ROOM_PRESENCE_INTERVAL_MS = 100;
/** Cada cuánto como mucho manda lo que ve quien tiene seguidores. */
export const ROOM_VIEWPORT_INTERVAL_MS = 100;
/** Elementos seleccionados que se comparten como mucho (seleccionar todo en un tablero enorme). */
export const ROOM_MAX_SELECTION = 1000;
/** Imágenes que los invitados pueden agregar a una sala (cuando el dueño lo permite). */
export const ROOM_GUEST_MAX_FILES = 20;
export const ROOM_GUEST_MAX_BYTES = 50 * 1024 * 1024;
/** Formatos de imagen de invitados: sin SVG (puede llevar scripts). */
export const ROOM_GUEST_IMAGE_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/gif", "image/webp"];
/** El servidor guarda los cambios de la sala con este retraso (y como mucho cada 5 s). */
export const ROOM_PERSIST_DELAY_MS = 1000;
export const ROOM_PERSIST_MAX_WAIT_MS = 5000;
const NAME_MAX = 40;

/** Por qué el servidor rechaza una conexión: el `message` del `connect_error` de socket.io. */
export const WS_REJECT = {
  invalid: "invalid",
  unauthorized: "unauthorized",
  notFound: "not-found",
} as const;

/** Cómo termina una sala para quien está dentro (mensaje `closed`). */
export const ROOM_END_REASONS = ["revoked", "deleted", "not-found", "full"] as const;

const colorSchema = z.object({ background: z.string().max(32), stroke: z.string().max(32) });
const ELEMENT_ID_MAX = 64;
const PEER_ID_MAX = 64;

/** Activo, sin tocar nada un rato (`idle`) o con la pestaña en segundo plano (`away`). */
export const PEER_STATES = ["active", "idle", "away"] as const;

/** Lo que cada quien muestra a los demás además de su puntero. */
export const presenceSchema = z.object({
  state: z.enum(PEER_STATES),
  selectedElementIds: z.array(z.string().max(ELEMENT_ID_MAX)).max(ROOM_MAX_SELECTION),
});

export const peerSchema = z.object({
  id: z.string(),
  name: z.string().max(NAME_MAX),
  color: colorSchema,
  isOwner: z.boolean(),
  ...presenceSchema.shape,
});

/** Lo que el dueño decide de su sala; viaja en el snapshot y cambia en vivo. */
export const roomSettingsSchema = z.object({ guestImages: z.boolean() });

/** Lo que ve alguien, en coordenadas de la escena: `[x1, y1, x2, y2]`. */
const boundsSchema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]);

const pointerSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  tool: z.enum(["pointer", "laser"]),
});

/** `auth` del handshake en ROOM_NAMESPACE: qué sala y cómo se llama el invitado. */
export const roomAuthSchema = z.object({
  roomId: z.string().min(1).max(64),
  token: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(NAME_MAX),
  color: colorSchema,
});

/** Eventos del cliente en ROOM_NAMESPACE: el nombre del evento es la clave. */
export const roomClientEvents = {
  elements: z.object({ elements: z.array(syncElementSchema).max(ROOM_MAX_ELEMENTS_PER_MESSAGE) }),
  pointer: z.object({ pointer: pointerSchema, button: z.enum(["up", "down"]) }),
  presence: presenceSchema,
  /** Empezar a seguir a alguien (su vista) o dejar de seguir (`null`). */
  follow: z.object({ peerId: z.string().max(PEER_ID_MAX).nullable() }),
  /** Lo que ve quien tiene seguidores; el servidor lo manda solo a ellos. */
  viewport: z.object({ bounds: boundsSchema }),
};

/**
 * Mensajes del servidor. En el cable `type` es el nombre del evento de socket.io y el resto su
 * contenido; dentro del código viajan juntos para validar y despachar con un solo esquema.
 */
export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("snapshot"),
    title: z.string(),
    appState: z.record(z.string(), z.unknown()),
    elements: z.array(syncElementSchema),
    you: peerSchema,
    peers: z.array(peerSchema),
    settings: roomSettingsSchema,
  }),
  z.object({ type: z.literal("elements"), elements: z.array(syncElementSchema) }),
  z.object({ type: z.literal("peers"), peers: z.array(peerSchema) }),
  z.object({ type: z.literal("pointer"), peerId: z.string(), pointer: pointerSchema, button: z.enum(["up", "down"]) }),
  z.object({ type: z.literal("presence"), peerId: z.string(), ...presenceSchema.shape }),
  /** Cuántos siguen a quien recibe el mensaje: solo entonces manda su vista. */
  z.object({ type: z.literal("followers"), count: z.number().int().nonnegative() }),
  z.object({ type: z.literal("viewport"), peerId: z.string(), bounds: boundsSchema }),
  z.object({ type: z.literal("settings"), settings: roomSettingsSchema }),
  z.object({ type: z.literal("closed"), reason: z.enum(ROOM_END_REASONS) }),
  /** Hay cambios nuevos para esta cuenta: el líder del sync hace pull. */
  z.object({ type: z.literal("poke"), rev: z.number() }),
]);

export const createRoomRequestSchema = z.object({ boardId: z.string().min(1).max(128) });
export const boardRoomQuerySchema = createRoomRequestSchema;
export const roomLinkSchema = z.object({ id: z.string(), token: z.string(), createdAt: z.number(), ...roomSettingsSchema.shape });
export const updateRoomRequestSchema = roomSettingsSchema;
export const boardRoomResponseSchema = z.object({ room: roomLinkSchema.nullable() });

export type Peer = z.infer<typeof peerSchema>;
/** Quién es alguien en la sala, sin su presencia (que cambia mientras está dentro). */
export type PeerIdentity = Omit<Peer, keyof Presence>;
export type Presence = z.infer<typeof presenceSchema>;
export type PeerState = (typeof PEER_STATES)[number];
export type ViewportBounds = z.infer<typeof boundsSchema>;
export type RoomAuth = z.infer<typeof roomAuthSchema>;
export type RoomPointerMessage = z.infer<typeof roomClientEvents.pointer>;
export type RoomEndReason = (typeof ROOM_END_REASONS)[number];
export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type RoomLink = z.infer<typeof roomLinkSchema>;
export type RoomSettings = z.infer<typeof roomSettingsSchema>;
export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;

/** URL de la sala. El token va en el fragmento: no llega al servidor al abrirla. */
export function roomUrl(origin: string, id: string, token: string): string {
  return `${origin}${ROOM_PATH}${encodeURIComponent(id)}#${TOKEN_PARAM}=${encodeURIComponent(token)}`;
}

/** Token desde `location.hash` (`#k=…`), o null. */
export function roomTokenFromFragment(hash: string): string | null {
  return fragmentParam(hash, TOKEN_PARAM);
}

/** Separa un mensaje en evento y contenido, como lo emite socket.io. */
export function toSocketEvent(message: ServerMessage): [ServerMessage["type"], Record<string, unknown>] {
  const { type, ...payload } = message;
  return [type, payload];
}

/** Junta evento y contenido recibidos y los valida; null si no es un mensaje conocido. */
export function fromSocketEvent(event: string, payload: unknown): ServerMessage | null {
  const body = typeof payload === "object" && payload !== null ? payload : {};
  const parsed = serverMessageSchema.safeParse({ ...body, type: event });
  return parsed.success ? parsed.data : null;
}
