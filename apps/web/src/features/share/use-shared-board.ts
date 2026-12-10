import { SHARE_POLL_MS, type SharedBoard } from "@trazo/shared";
import { useEffect, useRef } from "react";

import { fetchSharedBoard } from "@/lib/api/shares";
import { AppError } from "@/lib/errors";

interface SharedBoardHandlers {
  onChange: (board: SharedBoard) => void;
  onGone: (error: AppError) => void;
}

/**
 * Sondea el tablero compartido mientras la página está visible (cada 30 s, al volver a la
 * pestaña, al recuperar la red). El ETag hace que una ronda sin cambios no baje nada.
 * Los handlers viven en un ref: cambiarlos no reinicia el sondeo.
 */
export function useSharedBoardPolling(shareId: string, token: string, initialEtag: string | null, handlers: SharedBoardHandlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    let active = true;
    let running = false;
    let etag = initialEtag;

    const poll = async () => {
      if (running || document.visibilityState !== "visible") return;
      running = true;
      try {
        const result = await fetchSharedBoard(shareId, token, etag);
        if (!active || !result.changed) return;
        etag = result.etag;
        handlersRef.current.onChange(result.board);
      } catch (error) {
        // Sin red o servidor caído: se reintenta en la siguiente ronda.
        if (active && error instanceof AppError && error.code === "share/not-found") handlersRef.current.onGone(error);
      } finally {
        running = false;
      }
    };
    const onPoll = () => void poll();
    const onVisibility = () => {
      if (document.visibilityState === "visible") onPoll();
    };

    const timer = window.setInterval(onPoll, SHARE_POLL_MS);
    window.addEventListener("focus", onPoll);
    window.addEventListener("online", onPoll);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onPoll);
      window.removeEventListener("online", onPoll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [shareId, token, initialEtag]);
}
