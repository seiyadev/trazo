import { type RefObject, useEffect, useRef } from "react";

import { bindPenInput } from "@/features/editor/pen-events";
import { bindPenHover, type HoverRenderer } from "@/features/editor/pen-hover";
import type { AppState, ExcalidrawImperativeAPI } from "@/lib/excalidraw/types";
import type { HoverContext, HoverPreview } from "@/lib/pen/hover-preview";
import { PenInputController } from "@/lib/pen/pen-input-controller";
import type { CanvasViewport, ViewportValue } from "@/lib/pen/viewport-math";

export interface PenInputOptions {
  readonly oneFingerPan: boolean;
  readonly hoverPreview: boolean;
}

function readViewport(api: ExcalidrawImperativeAPI): CanvasViewport {
  const { scrollX, scrollY, zoom, offsetLeft, offsetTop } = api.getAppState();
  return { scrollX, scrollY, zoom: zoom.value, offsetLeft, offsetTop };
}

/**
 * Sin `captureUpdate` el cambio no entra en el historial de deshacer. Durante el
 * gesto, shouldCacheIgnoreZoom evita regenerar las cachés de cada elemento en
 * cada frame (lo mismo que hace el pinch de Excalidraw); al asentar se regeneran.
 */
function applyViewport(api: ExcalidrawImperativeAPI, next: ViewportValue, settled: boolean): void {
  api.updateScene({
    appState: {
      scrollX: next.scrollX,
      scrollY: next.scrollY,
      zoom: { value: next.zoom as AppState["zoom"]["value"] },
      shouldCacheIgnoreZoom: !settled,
    },
  });
}

function readHoverContext(api: ExcalidrawImperativeAPI, enabled: boolean): HoverContext {
  const state = api.getAppState();
  return {
    enabled,
    viewMode: state.viewModeEnabled,
    tool: state.activeTool.type,
    strokeWidth: state.currentItemStrokeWidth,
    strokeColor: state.currentItemStrokeColor,
    opacity: state.currentItemOpacity,
    zoom: state.zoom.value,
  };
}

/** Escribe en el overlay como mucho una vez por frame, sin pasar por el estado de React. */
function createOverlayRenderer(overlayRef: RefObject<HTMLElement | null>): HoverRenderer & { dispose(): void } {
  let pending: HoverPreview | null = null;
  let frame = 0;
  let shown = false;

  const paint = () => {
    frame = 0;
    const overlay = overlayRef.current;
    if (!overlay) return;
    shown = pending !== null;
    if (!pending) {
      overlay.hidden = true;
      return;
    }
    const { x, y, diameter, color, opacity } = pending;
    overlay.hidden = false;
    overlay.style.width = `${diameter}px`;
    overlay.style.height = `${diameter}px`;
    overlay.style.transform = `translate3d(${x - diameter / 2}px, ${y - diameter / 2}px, 0)`;
    // Color elegido por el usuario en Excalidraw: dato, no token de diseño.
    overlay.style.backgroundColor = color;
    overlay.style.opacity = String(opacity);
  };

  const schedule = (preview: HoverPreview | null) => {
    pending = preview;
    if (!frame) frame = requestAnimationFrame(paint);
  };

  return {
    show: (preview) => schedule(preview),
    // Cada movimiento del mouse pide ocultar: sin nada visible ni pendiente, no hay que pintar.
    hide: () => {
      if (shown || frame) schedule(null);
    },
    dispose: () => cancelAnimationFrame(frame),
  };
}

/** El dedo descartado ya no llega al "click afuera" de Excalidraw: los menús se cierran aquí. */
function closeMenus(api: ExcalidrawImperativeAPI): void {
  const { openMenu, openPopup, contextMenu } = api.getAppState();
  if (!openMenu && !openPopup && !contextMenu) return;
  api.updateScene({ appState: { openMenu: null, openPopup: null, contextMenu: null } });
}

/**
 * En modo lápiz los dedos navegan (1 dedo desplaza, 2 hacen zoom) y nunca
 * dibujan; el lápiz dibuja. Ver src/lib/pen/pen-input-controller.ts.
 */
export function usePenInput(
  api: ExcalidrawImperativeAPI | null,
  options: PenInputOptions,
  hoverOverlayRef: RefObject<HTMLElement | null>,
): void {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // Solo depende de `api`: los listeners deben quedar registrados antes que el
  // listener de captura que Excalidraw añade al editar texto.
  useEffect(() => {
    if (!api) return;

    const controller = new PenInputController({
      isActive: () => {
        const { penMode, viewModeEnabled } = api.getAppState();
        return penMode && !viewModeEnabled;
      },
      oneFingerPan: () => optionsRef.current.oneFingerPan,
      readViewport: () => readViewport(api),
      applyViewport: (next, settled) => applyViewport(api, next, settled),
      requestFrame: (callback) => {
        const id = requestAnimationFrame(callback);
        return () => cancelAnimationFrame(id);
      },
      onFingerDown: () => closeMenus(api),
    });

    const onVisibility = () => {
      if (document.visibilityState === "hidden") controller.reset();
    };
    const renderer = createOverlayRenderer(hoverOverlayRef);
    // La vista previa va primero: observa todos los movimientos antes de que el controlador descarte dedos.
    const unbindHover = bindPenHover(window, () => readHoverContext(api, optionsRef.current.hoverPreview), renderer);
    const unbindInput = bindPenInput(window, controller);
    document.addEventListener("visibilitychange", onVisibility);

    // Sin reset al desmontar: aplicaría un viewport sobre un Excalidraw ya desmontado.
    return () => {
      unbindInput();
      unbindHover();
      renderer.dispose();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [api, hoverOverlayRef]);
}
