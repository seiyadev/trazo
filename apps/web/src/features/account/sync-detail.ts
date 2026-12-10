import type { Messages } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { formatRelative } from "@/lib/format";
import type { SyncStatus } from "@/lib/sync/sync-store";

/** Explicación del fallo en el aviso de error: una imagen que no subió no es un tablero sin sincronizar. */
export function syncFailedDetail(status: Pick<SyncStatus, "error">, t: Messages): string {
  return status.error === "storage/upload-failed" ? t.sync.imagesFailedDetail : t.sync.failedDetail;
}

/** Línea bajo el estado del sync en Ajustes → Cuenta. */
export function syncDetail(status: SyncStatus, t: Messages, locale: Locale): string {
  if (status.phase === "offline") return t.sync.offlineDetail;
  if (status.phase === "unreachable") return t.sync.unreachableDetail;
  if (status.phase === "error") return syncFailedDetail(status, t);
  return status.lastSyncedAt ? t.sync.lastSynced(formatRelative(status.lastSyncedAt, locale)) : t.sync.never;
}
