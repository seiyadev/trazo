import { useCallback, useLayoutEffect, useRef, type FocusEvent, type RefObject } from "react";

const CARD_SELECTOR = "[data-board-id]";
const CARD_FOCUS_TARGET = "a[href], button";
/** Un diálogo de confirmación sigue montado mientras anima su salida; después Radix suelta el foco. */
const MODAL_EXIT_MS = 600;

export function focusBoardCard(list: HTMLElement | null, boardId: string): boolean {
  const card = list?.querySelector<HTMLElement>(`[data-board-id="${CSS.escape(boardId)}"]`);
  const target = card?.querySelector<HTMLElement>(CARD_FOCUS_TARGET);
  target?.focus();
  return Boolean(target);
}

const focusIsLost = () => !document.activeElement || document.activeElement === document.body;

/**
 * Cuando una tarjeta sale del grid (papelera, restaurar, mover, quitar favorito, borrar) llevándose
 * el foco, este caería en <body>. Se recuerda la última tarjeta con foco y, si desaparece, se pasa a
 * la que ocupa su lugar, o a `fallback` si el grid quedó vacío (WCAG 2.4.3). Devuelve el handler
 * `onFocus` para el contenedor del grid.
 */
export function useGridFocus(
  listRef: RefObject<HTMLElement | null>,
  ids: readonly string[],
  fallback: RefObject<HTMLElement | null>,
) {
  const last = useRef<{ id: string; index: number } | null>(null);
  const idsRef = useRef(ids);

  useLayoutEffect(() => {
    idsRef.current = ids;
    const previous = last.current;
    if (!previous || ids.includes(previous.id)) return;
    last.current = null;

    const restore = () => {
      const neighbor = ids[Math.min(previous.index, ids.length - 1)];
      if (!neighbor || !focusBoardCard(listRef.current, neighbor)) fallback.current?.focus();
    };
    if (focusIsLost()) {
      restore();
      return;
    }
    // El foco está en un diálogo o menú que se está cerrando: se espera a que lo suelte. Si el
    // usuario lo lleva a otro sitio entretanto, se respeta.
    const deadline = performance.now() + MODAL_EXIT_MS;
    let frame = requestAnimationFrame(function check() {
      if (focusIsLost()) restore();
      else if (performance.now() < deadline) frame = requestAnimationFrame(check);
    });
    return () => cancelAnimationFrame(frame);
  }, [ids, listRef, fallback]);

  return useCallback((event: FocusEvent<HTMLElement>) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>(CARD_SELECTOR)?.dataset.boardId;
    if (id) last.current = { id, index: idsRef.current.indexOf(id) };
  }, []);
}
