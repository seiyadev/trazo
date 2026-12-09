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

export { ModalLayer, useFloatingLayer };
