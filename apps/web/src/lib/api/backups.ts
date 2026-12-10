import { API_PREFIX, type ServerBackup, serverBackupListSchema, serverBackupSchema } from "@trazo/shared";

import { apiFetch } from "@/lib/api/client";

export async function listServerBackups(): Promise<ServerBackup[]> {
  return (await apiFetch("/backups", { schema: serverBackupListSchema })).backups;
}

export function createServerBackup(): Promise<ServerBackup> {
  return apiFetch("/backups", { method: "POST", schema: serverBackupSchema });
}

/** Navegar aquí descarga el zip: la API redirige a una URL firmada con `Content-Disposition`. */
export function serverBackupDownloadUrl(id: string): string {
  return `/${API_PREFIX}/backups/${encodeURIComponent(id)}/download`;
}
