import { toast } from "@/components/ui/toast";
import { importFiles } from "@/features/dashboard/board-files";
import { describeRestore } from "@/features/settings/backup-actions";
import type { FolderId } from "@/lib/db/types";

export async function importWithToasts(files: readonly File[], folderId: FolderId | null): Promise<void> {
  if (files.length === 0) return;
  const summary = await importFiles(files, folderId);

  if (summary.boards.length) {
    toast({
      title:
        summary.boards.length === 1
          ? `Importado “${summary.boards[0].title}”`
          : `${summary.boards.length} tableros importados`,
      variant: "success",
    });
  }
  if (summary.libraryItems) {
    toast({ title: `${summary.libraryItems} elementos añadidos a la librería`, variant: "success" });
  }
  for (const restore of summary.backups) {
    toast({ title: "Backup restaurado", description: describeRestore(restore), variant: "success" });
  }
  for (const failure of summary.failed) {
    toast({ title: `No se pudo importar ${failure.name}`, description: failure.reason, variant: "error" });
  }
}
