import { useEffect } from "react";

const CANVAS_VIEWPORT =
  "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";

/**
 * Mientras el canvas está montado, el zoom de la página se bloquea (igual que
 * en excalidraw.com) para que el pellizco y el doble toque lleguen a Excalidraw
 * en vez de hacer zoom en la página en iPad. El dashboard conserva el zoom del
 * navegador (WCAG 1.4.4), y también lo recupera el editor mientras hay un diálogo
 * propio abierto (`locked = false`): ahí no hay canvas que pellizcar.
 */
export function useCanvasViewport(locked = true) {
  useEffect(() => {
    if (!locked) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    const previous = meta.content;
    meta.content = CANVAS_VIEWPORT;
    return () => {
      meta.content = previous;
    };
  }, [locked]);
}
