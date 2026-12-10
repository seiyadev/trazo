import { z } from "zod";
import { fragmentParam } from "../fragment.js";
import { syncElementSchema } from "../sync/elements.js";

/** El token viaja en una cabecera, nunca en la URL de la petición (no queda en logs). */
export const SHARE_TOKEN_HEADER = "x-share-token";
/** Cada cuánto el visor pregunta si hubo cambios mientras está visible. */
export const SHARE_POLL_MS = 30_000;
/** Prefijo de la ruta del visor; el token va en el fragmento: `/s/<id>#t=<token>`. */
export const SHARE_PATH = "/s/";
const TOKEN_PARAM = "t";

const boardIdSchema = z.string().min(1).max(128);

export const createShareRequestSchema = z.object({ boardId: boardIdSchema });
export const boardShareQuerySchema = z.object({ boardId: boardIdSchema });

export const shareLinkSchema = z.object({
  id: z.string(),
  token: z.string(),
  createdAt: z.number(),
  lastUsedAt: z.number().nullable(),
});

export const boardShareResponseSchema = z.object({ share: shareLinkSchema.nullable() });

export const sharedBoardSchema = z.object({
  title: z.string(),
  appState: z.record(z.string(), z.unknown()),
  /** Solo los elementos visibles, en el orden del lienzo. */
  elements: z.array(syncElementSchema),
});

export const sharedFileResponseSchema = z.object({ url: z.string() });

export type CreateShareRequest = z.infer<typeof createShareRequestSchema>;
export type ShareLink = z.infer<typeof shareLinkSchema>;
export type SharedBoard = z.infer<typeof sharedBoardSchema>;

/** URL que se comparte. El token en el fragmento no llega al servidor al abrirla. */
export function shareUrl(origin: string, id: string, token: string): string {
  return `${origin}${SHARE_PATH}${encodeURIComponent(id)}#${TOKEN_PARAM}=${encodeURIComponent(token)}`;
}

/** Token desde `location.hash` (`#t=…`), o null. */
export function tokenFromFragment(hash: string): string | null {
  return fragmentParam(hash, TOKEN_PARAM);
}
