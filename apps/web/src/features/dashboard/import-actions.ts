import { toast } from "@/components/ui/toast";
import { importFiles } from "@/features/dashboard/board-files";
import { describeRestore } from "@/features/settings/backup-actions";
import { errorMessage, getMessages } from "@/i18n";
import type { FolderId } from "@/lib/db/types";

export async function importWithToasts(files: readonly File[], folderId: FolderId | null): Promise<void> {
  if (files.length === 0) return;
  const summary = await importFiles(files, folderId);
  const t = getMessages();

  if (summary.boards.length) {
    toast({
      title: summary.boards.length === 1 ? t.import.one(summary.boards[0].title) : t.import.many(summary.boards.length),
      variant: "success",
    });
  }
  if (summary.libraryItems) {
    toast({ title: t.import.library(summary.libraryItems), variant: "success" });
  }
  for (const restore of summary.backups) {
    toast({ title: t.backup.restored, description: describeRestore(restore), variant: "success" });
  }

  // Un solo toast para todos los fallos: soltar 20 archivos inválidos no debe apilar 20 alertas.
  const [first, ...rest] = summary.failed;
  if (!first) return;
  const unknownFormat = t.errors["file/unknown-format"];
  toast({
    title: rest.length ? t.import.failedMany(summary.failed.length) : t.import.failedOne(first.name),
    description: rest.length
      ? summary.failed.map((failure) => failure.name).join(", ")
      : errorMessage(first.error, t, unknownFormat),
    variant: "error",
  });
}
