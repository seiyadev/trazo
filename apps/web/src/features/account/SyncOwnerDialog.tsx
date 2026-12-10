import { Download, LogOut, Trash2, Upload } from "lucide-react";
import { useState } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { signOut } from "@/features/account/account-actions";
import { useAccount } from "@/features/account/account-store";
import { adoptLocalData, replaceLocalData } from "@/features/account/use-device-sync";
import { downloadAndMarkBackup } from "@/features/settings/backup-actions";
import { errorMessage, useT } from "@/i18n";
import { useSyncStatus } from "@/lib/sync/sync-store";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

/**
 * Este dispositivo sincronizaba con otra cuenta y tiene datos: el usuario decide si se suben a
 * la cuenta actual, si se borran (con un respaldo a mano) o si sale.
 */
export function SyncOwnerDialog() {
  const t = useT();
  const blocked = useSyncStatus((state) => state.phase === "blocked");
  const account = useAccount((state) => state.account);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, task: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await task();
    } catch (error) {
      toast({ title: t.errors.title, description: errorMessage(error, t), variant: "error" });
    } finally {
      setBusy(null);
    }
  };

  if (!account) return null;
  const disabled = busy !== null || undefined;

  return (
    <AlertDialog open={blocked}>
      <AlertDialogContent data-testid="sync-owner-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t.sync.ownerTitle}</AlertDialogTitle>
          <AlertDialogDescription>{t.sync.ownerDetail(account.name)}</AlertDialogDescription>
        </AlertDialogHeader>
        <p className="text-body-sm text-fg-muted">{t.sync.ownerWipeDetail}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" aria-disabled={disabled} onClick={() => void run("backup", downloadAndMarkBackup)}>
            <Download {...ICON} />
            {t.settings.downloadBackup}
          </Button>
        </div>
        <AlertDialogFooter>
          <Button variant="ghost" aria-disabled={disabled} onClick={() => void run("sign-out", signOut)}>
            <LogOut {...ICON} />
            {t.sync.ownerSignOut}
          </Button>
          <Button variant="danger" aria-disabled={disabled} onClick={() => void run("wipe", () => replaceLocalData(account.id))}>
            <Trash2 {...ICON} />
            {t.sync.ownerWipe}
          </Button>
          <Button aria-disabled={disabled} onClick={() => void run("adopt", () => adoptLocalData(account.id))}>
            <Upload {...ICON} />
            {t.sync.ownerMerge}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
