import { toast } from "@/components/ui/toast";
import { createBackup, markBackupDone, restoreBackup, type RestoreResult } from "@/lib/backup/backup";
import { downloadBlob } from "@/lib/blob";

export async function downloadAndMarkBackup(): Promise<void> {
  try {
    const { blob, fileName, boardCount } = await createBackup();
    downloadBlob(blob, fileName);
    await markBackupDone();
    toast({
      title: "Backup descargado",
      description: `${boardCount} ${boardCount === 1 ? "tablero" : "tableros"} en ${fileName}.`,
      variant: "success",
    });
  } catch (error) {
    console.error(error);
    toast({ title: "No se pudo crear el backup", variant: "error" });
  }
}

export function describeRestore({ added, updated, skipped }: RestoreResult): string {
  const parts = [];
  if (added) parts.push(`${added} nuevos`);
  if (updated) parts.push(`${updated} actualizados`);
  if (skipped) parts.push(`${skipped} sin cambios (aquí había una versión igual o más reciente)`);
  return parts.join(", ") || "No había tableros en el backup.";
}

export async function restoreBackupWithToast(file: File): Promise<void> {
  try {
    const result = await restoreBackup(file);
    toast({ title: "Backup restaurado", description: describeRestore(result), variant: "success" });
  } catch (error) {
    toast({
      title: "No se pudo restaurar",
      description: error instanceof Error ? error.message : undefined,
      variant: "error",
    });
  }
}
