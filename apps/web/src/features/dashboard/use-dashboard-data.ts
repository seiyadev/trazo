import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo } from "react";

import { useLocale } from "@/i18n";
import { getLastBackupAt } from "@/lib/db/meta";
import { db } from "@/lib/db/schema";
import type { Board, Folder, Tag } from "@/lib/db/types";
import { compareText } from "@/lib/format";

/** `undefined` mientras la primera lectura está en curso. */
export function useBoards(): Board[] | undefined {
  return useLiveQuery(() => db.boards.toArray(), []);
}

/** `undefined` mientras carga: así un enlace a una carpeta borrada se distingue de "aún no se sabe". */
export function useFolders(): Folder[] | undefined {
  return useLiveQuery(() => db.folders.orderBy("order").toArray(), []);
}

export function useTags(): Tag[] | undefined {
  const locale = useLocale();
  return useLiveQuery(
    async () => (await db.tags.toArray()).sort((a, b) => compareText(a.name, b.name, locale)),
    [locale],
  );
}

export function useLastBackupAt(): number | null | undefined {
  return useLiveQuery(() => getLastBackupAt(), []);
}

/**
 * Object URL de la miniatura de un tablero en el tema activo (se revoca al cambiar o desmontar)
 * + el color de su canvas.
 */
export function useThumbnail(boardId: string, dark: boolean): { url: string; background: string } | null {
  const record = useLiveQuery(async () => (await db.thumbnails.get(boardId)) ?? null, [boardId], null);
  const url = useMemo(
    () => (record ? URL.createObjectURL(new Blob([dark ? record.darkData : record.data], { type: record.mimeType })) : null),
    [record, dark],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url && record ? { url, background: record.background ?? "#ffffff" } : null;
}
