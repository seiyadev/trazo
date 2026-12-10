import { type RefObject, useEffect } from "react";

import type { ExcalidrawImperativeAPI } from "@/lib/excalidraw/types";

/**
 * Excalidraw 0.18.1 decide su diseño móvil en un ResizeObserver que no vuelve a pintar si su
 * `onResize` ya guardó el tamaño nuevo: `excalidraw--mobile` queda viejo hasta otro render (al rotar
 * el iPad, la barra de escritorio en un teléfono). Un observador creado después del suyo corre
 * después (orden de creación) y le pide un render con el diseño ya decidido.
 */
export function useExcalidrawLayoutRefresh(api: ExcalidrawImperativeAPI | null, container: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = container.current;
    if (!api || !element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => api.refresh());
    observer.observe(element);
    return () => observer.disconnect();
  }, [api, container]);
}
