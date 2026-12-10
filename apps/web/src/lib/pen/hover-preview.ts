// Vista previa del trazo cuando el lápiz se acerca sin tocar (hover del Apple
// Pencil en iPad M2+, Air view del S Pen): un círculo con el grosor que tendrá
// el trazo a mano alzada en el punto donde va a caer.

/** Parámetros de perfect-freehand en Excalidraw 0.18.1 (chunk-4FTI6OG3.js:9320-9321). */
const FREEDRAW_SIZE_FACTOR = 4.25;
const FREEDRAW_THINNING = 0.6;
/** Presión media: la que informan los lápices al apoyarse con suavidad. */
const TYPICAL_PRESSURE = 0.5;

/** Sin eventos de hover durante este tiempo, el lápiz se alejó: se oculta la vista previa. */
export const HOVER_PREVIEW_TIMEOUT_MS = 1200;
/** La vista previa es más tenue que el trazo real para no confundirse con él. */
const PREVIEW_ALPHA = 0.6;
const EXCALIDRAW_MAX_OPACITY = 100;
const HOVER_TOOLS: ReadonlySet<string> = new Set(["freedraw"]);

/**
 * Diámetro en pantalla del trazo a mano alzada. perfect-freehand calcula el
 * radio como size · easing(0.5 − thinning · (0.5 − presión)), con easing seno.
 */
export function freedrawStrokeDiameter(strokeWidth: number, zoom: number, pressure = TYPICAL_PRESSURE): number {
  const size = strokeWidth * FREEDRAW_SIZE_FACTOR;
  const radius = size * Math.sin(((0.5 - FREEDRAW_THINNING * (0.5 - pressure)) * Math.PI) / 2);
  return 2 * radius * zoom;
}

export interface HoverSample {
  readonly pointerType: string;
  /** 0 = sin contacto (hover). */
  readonly buttons: number;
  readonly x: number;
  readonly y: number;
  readonly onCanvas: boolean;
}

export interface HoverContext {
  readonly enabled: boolean;
  readonly viewMode: boolean;
  readonly tool: string;
  readonly strokeWidth: number;
  readonly strokeColor: string;
  /** 0-100, como currentItemOpacity de Excalidraw. */
  readonly opacity: number;
  readonly zoom: number;
}

export interface HoverPreview {
  /** Centro en coordenadas de la ventana. */
  readonly x: number;
  readonly y: number;
  readonly diameter: number;
  readonly color: string;
  /** 0-1, para CSS. */
  readonly opacity: number;
}

export function hoverPreviewFor(sample: HoverSample, context: HoverContext): HoverPreview | null {
  if (!context.enabled || context.viewMode) return null;
  if (sample.pointerType !== "pen" || sample.buttons !== 0 || !sample.onCanvas) return null;
  if (!HOVER_TOOLS.has(context.tool)) return null;

  return {
    x: sample.x,
    y: sample.y,
    diameter: freedrawStrokeDiameter(context.strokeWidth, context.zoom),
    color: context.strokeColor,
    opacity: (context.opacity / EXCALIDRAW_MAX_OPACITY) * PREVIEW_ALPHA,
  };
}
