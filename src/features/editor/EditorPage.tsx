import { useLiveQuery } from "dexie-react-hooks";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams } from "react-router";

import { NotFound } from "@/app/NotFound";
import { BoardEditor } from "@/features/editor/BoardEditor";
import { loadEditorData, type EditorData } from "@/features/editor/load-editor-data";
import { useBoardLock } from "@/features/editor/use-board-lock";
import { useT } from "@/i18n";
import { markOpened } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import { useTheme } from "@/lib/theme";

function EditorLoading() {
  const t = useT();

  return (
    <main className="grid h-full place-content-center gap-3 text-center" aria-busy="true">
      <Loader2 className="mx-auto text-fg-subtle motion-safe:animate-spin" size={20} strokeWidth={1.75} aria-hidden />
      <p role="status" className="font-mono text-mono text-fg-muted">
        {t.editor.loading}
      </p>
    </main>
  );
}

/** Ruta `/b/:boardId` (chunk lazy con Excalidraw). */
export function EditorPage() {
  const t = useT();
  const { boardId = "" } = useParams();
  const board = useLiveQuery(async () => (await db.boards.get(boardId)) ?? null, [boardId]);
  const lock = useBoardLock(boardId);
  const exists = board != null && board.deletedAt === null;
  const mountKey = `${boardId}:${lock.generation}`;
  const [loaded, setLoaded] = useState<{ key: string; data: EditorData | null } | null>(null);

  useEffect(() => {
    if (!exists || lock.state === "acquiring") return;
    let active = true;
    void loadEditorData(boardId, useTheme.getState().resolved).then((data) => {
      if (active) setLoaded({ key: mountKey, data });
    });
    return () => {
      active = false;
    };
  }, [boardId, exists, lock.state, mountKey]);

  useEffect(() => {
    if (exists) void markOpened(boardId);
  }, [boardId, exists]);

  if (board === undefined) return <EditorLoading />;
  if (!exists) return <NotFound message={t.editor.missing} />;
  if (lock.state === "acquiring" || !loaded || loaded.key !== mountKey) return <EditorLoading />;
  if (!loaded.data) return <NotFound message={t.editor.loadFailed} />;

  return (
    <BoardEditor
      key={mountKey}
      board={board}
      data={loaded.data}
      readOnly={lock.state === "readonly"}
      onTakeOver={() => void lock.takeOver()}
      setBeforeRelease={lock.setBeforeRelease}
    />
  );
}
