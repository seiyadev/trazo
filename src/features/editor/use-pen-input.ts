import { useEffect, useRef } from "react";

import { bindPenInput } from "@/features/editor/pen-events";
import type { AppState, ExcalidrawImperativeAPI } from "@/lib/excalidraw/types";
import { PenInputController } from "@/lib/pen/pen-input-controller";
import type { CanvasViewport, ViewportValue } from "@/lib/pen/viewport-math";

export interface PenInputOptions {
  readonly oneFingerPan: boolean;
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
export function usePenInput(api: ExcalidrawImperativeAPI | null, options: PenInputOptions): void {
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
    const unbind = bindPenInput(window, controller);
    document.addEventListener("visibilitychange", onVisibility);

    // Sin reset al desmontar: aplicaría un viewport sobre un Excalidraw ya desmontado.
    return () => {
      unbind();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [api]);
}
