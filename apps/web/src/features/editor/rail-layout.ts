/**
 * Dónde va la barra del editor (volver, título, guardado, sala). Excalidraw la pone junto a sus
 * herramientas, donde solo cabe en pantallas anchas; más angosto baja a una fila propia.
 */
export type RailPlacement = "toolbar" | "row";

export interface RailLayout {
  placement: RailPlacement;
  /** Textos junto a los iconos ("Tableros", "Guardado", "En vivo"); sin ellos, solo iconos. */
  labels: boolean;
}

/** Desde aquí cabe junto a las herramientas, en iconos (iPad de 11" horizontal mide 1194). */
export const RAIL_TOOLBAR_MIN_WIDTH = 1180;
/** Desde aquí caben también los textos; con sala hace falta más (isla de la sala con avatares). */
export const RAIL_LABELS_MIN_WIDTH = 1280;
export const RAIL_LABELS_IN_ROOM_MIN_WIDTH = 1440;

export function railLayout(width: number, inRoom: boolean): RailLayout {
  if (width < RAIL_TOOLBAR_MIN_WIDTH) return { placement: "row", labels: false };
  return { placement: "toolbar", labels: width >= (inRoom ? RAIL_LABELS_IN_ROOM_MIN_WIDTH : RAIL_LABELS_MIN_WIDTH) };
}

/** Anchos donde cambia la disposición: el hook escucha estos en vez de cada `resize`. */
export const RAIL_BREAKPOINTS = [RAIL_TOOLBAR_MIN_WIDTH, RAIL_LABELS_MIN_WIDTH, RAIL_LABELS_IN_ROOM_MIN_WIDTH] as const;

/** Avatares en la isla de la sala, contando el "+N". */
export function avatarSlots(layout: RailLayout): number {
  return layout.labels ? 4 : 3;
}

/**
 * Ancho máximo del título: junto a las herramientas el espacio es fijo; en su fila se encoge con
 * la ventana (desde 320px) porque lo demás de la barra no se encoge.
 */
export function railTitleWidth(layout: RailLayout): string {
  if (layout.placement === "row") return "max-w-60 shrink";
  return layout.labels ? "max-w-60 shrink-0" : "max-w-50 shrink-0";
}
