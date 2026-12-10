import type { RoomLink } from "@trazo/shared";
import { useEffect, useMemo, useState } from "react";

import { toast } from "@/components/ui/toast";
import { useAccount } from "@/features/account/account-store";
import { useLiveRoom } from "@/features/room/use-live-room";
import { getMessages } from "@/i18n";
import { getBoardRoom } from "@/lib/api/rooms";
import type { ExcalidrawImperativeAPI } from "@/lib/excalidraw/types";
import { OWNER_COLOR } from "@/lib/room/identity";

/**
 * La sala del tablero, del lado del dueño: si hay una activa, el editor entra solo (con la sesión)
 * y sigue guardando como siempre; lo que llega de la sala pasa por el autoguardado.
 */
export function useOwnerRoom(boardId: string, api: ExcalidrawImperativeAPI | null, enabled: boolean) {
  const account = useAccount((state) => (state.status === "signed-in" ? state.account : null));
  const [room, setRoom] = useState<RoomLink | null>(null);
  const [loading, setLoading] = useState(true);
  const active = enabled && account !== null;

  useEffect(() => {
    if (!active) return;
    let current = true;
    getBoardRoom(boardId)
      .then((found) => current && setRoom(found))
      // Sin red o tablero que aún no sube: sin sala; el diálogo permite abrir una después.
      .catch(() => current && setRoom(null))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [boardId, active]);

  const name = account?.name ?? "";
  const identity = useMemo(() => ({ name: name.trim().slice(0, 40) || "trazo", color: { ...OWNER_COLOR } }), [name]);
  const live = useLiveRoom({
    access: active ? room : null,
    identity,
    api,
    onEnd: (reason) => {
      setRoom(null);
      // Un tablero borrado ya muestra su propio aviso.
      if (reason !== "deleted") toast({ title: getMessages().room.closed, variant: "info" });
    },
  });

  return { room: active ? room : null, loading: active && loading, setRoom, ...live };
}
