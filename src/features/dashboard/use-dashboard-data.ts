import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo } from "react";

import { getLastBackupAt } from "@/lib/db/meta";
import { db } from "@/lib/db/schema";
import type { Board, Folder, Tag } from "@/lib/db/types";

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

/** `undefined` while the first read is in flight. */
export function useBoards(): Board[] | undefined {
  return useLiveQuery(() => db.boards.toArray(), []);
}

export function useFolders(): Folder[] {
  return useLiveQuery(() => db.folders.orderBy("order").toArray(), [], []);
}

export function useTags(): Tag[] {
  return useLiveQuery(async () => (await db.tags.toArray()).sort((a, b) => collator.compare(a.name, b.name)), [], []);
}

export function useLastBackupAt(): number | null | undefined {
  return useLiveQuery(() => getLastBackupAt(), []);
}

/** Object URL for a board's thumbnail (revoked when it changes or unmounts) + its canvas color. */
export function useThumbnail(boardId: string): { url: string; background: string } | null {
  const record = useLiveQuery(async () => (await db.thumbnails.get(boardId)) ?? null, [boardId], null);
  const url = useMemo(
    () => (record ? URL.createObjectURL(new Blob([record.data], { type: record.mimeType })) : null),
    [record],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url && record ? { url, background: record.background ?? "#ffffff" } : null;
}
