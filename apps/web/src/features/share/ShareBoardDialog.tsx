import { type ShareLink, shareUrl } from "@trazo/shared";
import { Copy, Link2, Link2Off } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { useAccount } from "@/features/account/account-store";
import { syncNow } from "@/features/account/use-device-sync";
import { errorMessage, useLocale, useT } from "@/i18n";
import { createBoardShare, getBoardShare, revokeShare } from "@/lib/api/shares";
import { AppError } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { waitForSync } from "@/lib/sync/sync-store";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

interface ShareBoardDialogProps {
  boardId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShareBoardDialog({ boardId, open, onOpenChange }: ShareBoardDialogProps) {
  const t = useT();
  const signedIn = useAccount((state) => state.status === "signed-in");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <div className="grid gap-4" data-testid="share-dialog">
          <DialogHeader>
            <DialogTitle>{t.share.title}</DialogTitle>
            <DialogDescription>{t.share.detail}</DialogDescription>
          </DialogHeader>
          {/* Se remonta en cada apertura: el enlace se consulta de nuevo. */}
          {open && signedIn ? <ShareLinkPanel boardId={boardId} /> : null}
          {open && !signedIn ? <p className="text-body-sm text-fg-muted">{t.share.signInFirst}</p> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type PanelState = { status: "loading" } | { status: "ready"; share: ShareLink | null } | { status: "error"; error: unknown };

function ShareLinkPanel({ boardId }: { boardId: string }) {
  const t = useT();
  const locale = useLocale();
  const [state, setState] = useState<PanelState>({ status: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getBoardShare(boardId).then(
      (share) => active && setState({ status: "ready", share }),
      (error: unknown) => active && setState({ status: "error", error }),
    );
    return () => {
      active = false;
    };
  }, [boardId]);

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (error) {
      toast({ title: t.share.failed, description: errorMessage(error, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      setState({ status: "ready", share: await createOnceSynced(boardId) });
    });

  const revoke = (share: ShareLink) =>
    run(async () => {
      await revokeShare(share.id);
      setState({ status: "ready", share: null });
      toast({ title: t.share.revoked, variant: "success" });
    });

  if (state.status === "loading") return <p className="text-body-sm text-fg-muted">{t.share.loading}</p>;
  if (state.status === "error") {
    return (
      <p className="text-body-sm text-fg-muted" role="alert">
        {errorMessage(state.error, t)}
      </p>
    );
  }
  if (!state.share) {
    return (
      <div className="grid gap-3">
        <p className="text-body-sm text-fg-muted">{t.share.notShared}</p>
        <div>
          <Button aria-disabled={busy || undefined} onClick={() => void create()}>
            <Link2 {...ICON} />
            {busy ? t.share.creating : t.share.create}
          </Button>
        </div>
      </div>
    );
  }

  const share = state.share;
  // El origen donde corre la app (en producción coincide con APP_ORIGIN; en local, localhost).
  const url = shareUrl(window.location.origin, share.id, share.token);
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <p className="text-label font-medium text-fg-default">{t.share.link}</p>
        {/* Texto seleccionable, no un campo: los inputs sobre el canvas activan Scribble en iPad. */}
        <p data-testid="share-url" className="rounded-md bg-bg-sunken px-3 py-2 font-mono text-mono break-all text-fg-default select-all">
          {url}
        </p>
        <p className="text-body-sm text-fg-muted">
          {share.lastUsedAt ? t.share.lastUsed(formatRelative(share.lastUsedAt, locale)) : t.share.neverUsed}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copyLink(url, t)}>
          <Copy {...ICON} />
          {t.share.copy}
        </Button>
        <Button variant="outline" aria-disabled={busy || undefined} onClick={() => void revoke(share)}>
          <Link2Off {...ICON} />
          {t.share.revoke}
        </Button>
      </div>
    </div>
  );
}

/** Cuánto esperar a que un tablero recién creado suba antes de rendirse. */
const SYNC_WAIT_MS = 15_000;

/** El servidor solo comparte tableros que ya tiene: si aún no llegó, espera una pasada y reintenta. */
async function createOnceSynced(boardId: string): Promise<ShareLink> {
  const startedAt = Date.now();
  syncNow();
  try {
    return await createBoardShare(boardId);
  } catch (error) {
    if (!(error instanceof AppError && error.code === "share/board-not-synced")) throw error;
    await waitForSync(startedAt, SYNC_WAIT_MS);
    return createBoardShare(boardId);
  }
}

async function copyLink(url: string, t: ReturnType<typeof useT>) {
  try {
    await navigator.clipboard.writeText(url);
    toast({ title: t.share.copied, variant: "success" });
  } catch {
    toast({ title: t.share.copyFailed, variant: "warning" });
  }
}
