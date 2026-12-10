import { toast } from "@/components/ui/toast";
import { errorMessage, getMessages } from "@/i18n";
import { createBackup, markBackupDone, restoreBackup, type RestoreResult } from "@/lib/backup/backup";
import { downloadBlob } from "@/lib/blob";

export async function downloadAndMarkBackup(): Promise<void> {
  const t = getMessages();
  try {
    const { blob, fileName, boardCount } = await createBackup();
    downloadBlob(blob, fileName);
    await markBackupDone();
    toast({ title: t.backup.downloaded, description: t.backup.downloadedDetail(boardCount, fileName), variant: "success" });
  } catch (error) {
    console.error(error);
    toast({ title: t.backup.downloadFailed, description: errorMessage(error, t), variant: "error" });
  }
}

export function describeRestore({ added, updated, skipped }: RestoreResult): string {
  return getMessages().backup.summary(added, updated, skipped);
}

export async function restoreBackupWithToast(file: File): Promise<void> {
  const t = getMessages();
  try {
    const result = await restoreBackup(file);
    toast({ title: t.backup.restored, description: describeRestore(result), variant: "success" });
  } catch (error) {
    toast({ title: t.backup.restoreFailed, description: errorMessage(error, t), variant: "error" });
  }
}
