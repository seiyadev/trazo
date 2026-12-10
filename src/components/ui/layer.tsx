import * as React from "react";

/**
 * El contenido flotante (menús, popovers, tooltips, selects, hover cards) se
 * monta con portal en <body> con `z-(--z-dropdown)`, que queda *debajo* de los
 * diálogos y sheets (`z-(--z-modal)`). El contenido modal envuelve a sus hijos
 * en `ModalLayer` para que lo flotante abierto desde un diálogo quede encima:
 * mismo z-index que el modal, pero después en el DOM, por lo que se pinta arriba.
 */
const ModalLayerContext = React.createContext(false);

function ModalLayer({ children }: { children: React.ReactNode }) {
  return <ModalLayerContext value>{children}</ModalLayerContext>;
}

/** Utilidad de z-index para contenido flotante con portal, consciente de un modal que lo contenga. */
function useFloatingLayer() {
  return React.use(ModalLayerContext) ? "z-(--z-modal)" : "z-(--z-dropdown)";
}

/**
 * Las teclas pulsadas dentro de un modal no deben llegar a los atajos globales de la página de
 * detrás: Excalidraw escucha en `document` y, con foco en un botón del diálogo, `r` cambiaría de
 * herramienta y Supr borraría la selección. React escucha en el contenedor del portal (<body>), así
 * que detener aquí la propagación corta el evento antes de `document`. Escape sigue funcionando:
 * Radix lo atiende en fase de captura.
 */
function containKeyboard<E extends Element>(onKeyDown?: React.KeyboardEventHandler<E>): React.KeyboardEventHandler<E> {
  return (event) => {
    onKeyDown?.(event);
    event.stopPropagation();
  };
}

export { ModalLayer, useFloatingLayer, containKeyboard };
