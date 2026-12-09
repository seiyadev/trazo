// Reconciliación de penMode/penDetected entre Excalidraw y las preferencias del
// dispositivo. restore() descarta penDetected cuando penMode está apagado, y
// Excalidraw lo llama dos veces al montar (index.js:25262): sin reponerlo, el
// siguiente toque del lápiz volvería a encender el modo lápiz que el usuario apagó.

export interface PenFlags {
  readonly penMode: boolean;
  readonly penDetected: boolean;
}

export interface PenFlagsReconciliation {
  /** Valores a guardar, o null si no cambió nada. */
  readonly persist: PenFlags | null;
  /** Excalidraw perdió penDetected: hay que reponerlo. */
  readonly restoreDetected: boolean;
}

/** `saved` = lo último guardado; `current` = el appState de Excalidraw. penDetected nunca vuelve a false. */
export function reconcilePenFlags(saved: PenFlags, current: PenFlags): PenFlagsReconciliation {
  const next: PenFlags = {
    penMode: current.penMode,
    penDetected: saved.penDetected || current.penDetected,
  };
  const changed = next.penMode !== saved.penMode || next.penDetected !== saved.penDetected;

  return {
    persist: changed ? next : null,
    restoreDetected: saved.penDetected && !current.penDetected,
  };
}
