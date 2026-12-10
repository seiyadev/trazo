import { ROOM_GUEST_MAX_BYTES, ROOM_GUEST_MAX_FILES, type RoomLink, roomUrl } from "@trazo/shared";
import { Copy, Radio, X } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { useAccount } from "@/features/account/account-store";
import type { LiveRoomState } from "@/features/room/use-live-room";
import { onceSynced } from "@/features/share/once-synced";
import { errorMessage, useT } from "@/i18n";
import { closeRoom, createBoardRoom, updateRoom } from "@/lib/api/rooms";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;
const BYTES_PER_MB = 1024 * 1024;

interface LiveRoomDialogProps {
  boardId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  room: RoomLink | null;
  /** Mientras se consulta si el tablero ya tiene sala. */
  loading: boolean;
  state: LiveRoomState;
  onRoomChange: (room: RoomLink | null) => void;
}

/** Menú del tablero → "Sala en vivo…": abrir la sala, copiar el enlace o cerrarla. */
export function LiveRoomDialog({ boardId, open, onOpenChange, room, loading, state, onRoomChange }: LiveRoomDialogProps) {
  const t = useT();
  const signedIn = useAccount((current) => current.status === "signed-in");
  const [busy, setBusy] = useState(false);

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (error) {
      toast({ title: t.room.failed, description: errorMessage(error, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const create = () => run(async () => onRoomChange(await onceSynced(() => createBoardRoom(boardId))));
  const setGuestImages = (current: RoomLink, guestImages: boolean) =>
    run(async () => onRoomChange(await updateRoom(current.id, { guestImages })));
  const close = (current: RoomLink) =>
    run(async () => {
      await closeRoom(current.id);
      onRoomChange(null);
      toast({ title: t.room.closed, variant: "success" });
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <div className="grid gap-4" data-testid="room-dialog">
          <DialogHeader>
            <DialogTitle>{t.room.title}</DialogTitle>
            <DialogDescription>{t.room.detail}</DialogDescription>
          </DialogHeader>
          {!signedIn ? <p className="text-body-sm text-fg-muted">{t.room.signInFirst}</p> : null}
          {signedIn && loading ? <p className="text-body-sm text-fg-muted">{t.room.loading}</p> : null}
          {signedIn && !loading && !room ? (
            <div className="grid gap-3">
              <p className="text-body-sm text-fg-muted">{t.room.none}</p>
              <div>
                <Button aria-disabled={busy || undefined} onClick={() => void create()}>
                  <Radio {...ICON} />
                  {busy ? t.room.creating : t.room.create}
                </Button>
              </div>
            </div>
          ) : null}
          {signedIn && !loading && room ? (
            <RoomLinkPanel
              room={room}
              people={state.members.length + 1}
              busy={busy}
              onGuestImagesChange={(guestImages) => void setGuestImages(room, guestImages)}
              onClose={() => void close(room)}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface RoomLinkPanelProps {
  room: RoomLink;
  people: number;
  busy: boolean;
  onGuestImagesChange: (guestImages: boolean) => void;
  onClose: () => void;
}

function RoomLinkPanel({ room, people, busy, onGuestImagesChange, onClose }: RoomLinkPanelProps) {
  const t = useT();
  // El origen donde corre la app (en producción coincide con APP_ORIGIN; en local, localhost).
  const url = roomUrl(window.location.origin, room.id, room.token);

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <p className="text-label font-medium text-fg-default">{t.room.link}</p>
        {/* Texto seleccionable, no un campo: los inputs sobre el canvas activan Scribble en iPad. */}
        <p data-testid="room-url" className="rounded-md bg-bg-sunken px-3 py-2 font-mono text-mono break-all text-fg-default select-all">
          {url}
        </p>
        <p className="text-body-sm text-fg-muted">{t.room.people(people)}</p>
      </div>
      <GuestImagesSwitch checked={room.guestImages} busy={busy} onChange={onGuestImagesChange} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copyLink(url, t)}>
          <Copy {...ICON} />
          {t.room.copy}
        </Button>
        <Button variant="outline" aria-disabled={busy || undefined} onClick={onClose}>
          <X {...ICON} />
          {t.room.close}
        </Button>
      </div>
    </div>
  );
}

/** Las imágenes de invitados van al almacenamiento del dueño: apagadas hasta que lo decida. */
function GuestImagesSwitch({ checked, busy, onChange }: { checked: boolean; busy: boolean; onChange: (checked: boolean) => void }) {
  const t = useT();
  const id = useId();
  return (
    // Toda la fila es el área táctil (≥ 44 px) y alterna el switch.
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
      <span className="grid gap-0.5">
        <span id={`${id}-title`} className="text-body-sm text-fg-default">
          {t.room.guestImages}
        </span>
        <span id={`${id}-hint`} className="text-body-sm text-fg-muted">
          {t.room.guestImagesHint(ROOM_GUEST_MAX_FILES, ROOM_GUEST_MAX_BYTES / BYTES_PER_MB)}
        </span>
      </span>
      <Switch
        id={id}
        data-testid="room-guest-images"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint`}
        checked={checked}
        disabled={busy}
        onCheckedChange={onChange}
      />
    </label>
  );
}

async function copyLink(url: string, t: ReturnType<typeof useT>) {
  try {
    await navigator.clipboard.writeText(url);
    toast({ title: t.room.copied, variant: "success" });
  } catch {
    toast({ title: t.room.copyFailed, variant: "warning" });
  }
}
