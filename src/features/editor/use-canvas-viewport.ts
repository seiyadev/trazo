import { useEffect } from "react";

const CANVAS_VIEWPORT =
  "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";

/**
 * While the canvas is mounted, page zoom is locked (same as excalidraw.com) so
 * pinch and double-tap reach Excalidraw instead of zooming the page on iPad.
 * The dashboard keeps browser zoom (WCAG 1.4.4).
 */
export function useCanvasViewport() {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    const previous = meta.content;
    meta.content = CANVAS_VIEWPORT;
    return () => {
      meta.content = previous;
    };
  }, []);
}
