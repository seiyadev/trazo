import * as React from "react";

/**
 * Floating content (menus, popovers, tooltips, selects, hover cards) is
 * portaled to <body> with `z-(--z-dropdown)`, which sits *below* dialogs and
 * sheets (`z-(--z-modal)`). Modal content wraps its children in `ModalLayer`
 * so floating content opened from inside a dialog stacks above it: same
 * z-index as the modal, later in the DOM, so it paints on top.
 */
const ModalLayerContext = React.createContext(false);

function ModalLayer({ children }: { children: React.ReactNode }) {
  return <ModalLayerContext value>{children}</ModalLayerContext>;
}

/** z-index utility for portaled floating content, aware of an enclosing modal. */
function useFloatingLayer() {
  return React.use(ModalLayerContext) ? "z-(--z-modal)" : "z-(--z-dropdown)";
}

export { ModalLayer, useFloatingLayer };
