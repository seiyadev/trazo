import { useCallback, useEffect, useRef, useState } from "react";

import { BoardLock } from "@/lib/excalidraw/board-lock";

export type LockState = "acquiring" | "owner" | "readonly";

/**
 * Owner/read-only state for one board. `generation` changes whenever the
 * editor must remount with fresh data (took over, or lost to another tab).
 */
export function useBoardLock(boardId: string) {
  // Keyed by board: a new boardId reads as "acquiring" without a reset effect.
  const [lockState, setLockState] = useState<{ boardId: string; state: LockState }>({
    boardId,
    state: "acquiring",
  });
  const state = lockState.boardId === boardId ? lockState.state : "acquiring";
  const [generation, setGeneration] = useState(0);
  const lockRef = useRef<BoardLock | null>(null);
  const beforeReleaseRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let active = true;
    const lock = new BoardLock(boardId, {
      beforeRelease: () => beforeReleaseRef.current(),
      onLost: () => {
        if (!active) return;
        setLockState({ boardId, state: "readonly" });
        setGeneration((g) => g + 1);
      },
    });
    lockRef.current = lock;
    void lock.tryAcquire().then((owner) => {
      if (active) setLockState({ boardId, state: owner ? "owner" : "readonly" });
    });
    return () => {
      active = false;
      lock.dispose();
      if (lockRef.current === lock) lockRef.current = null;
    };
  }, [boardId]);

  const takeOver = useCallback(async () => {
    const lock = lockRef.current;
    if (!lock) return;
    setLockState({ boardId, state: "acquiring" });
    await lock.takeOver();
    setLockState({ boardId, state: "owner" });
    setGeneration((g) => g + 1);
  }, [boardId]);

  const setBeforeRelease = useCallback((fn: () => Promise<void>) => {
    beforeReleaseRef.current = fn;
  }, []);

  return { state, generation, takeOver, setBeforeRelease };
}
