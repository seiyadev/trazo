import { useLiveQuery } from "dexie-react-hooks";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams } from "react-router";

import { NotFound } from "@/app/NotFound";
import { BoardEditor } from "@/features/editor/BoardEditor";
import { loadEditorData, type EditorData } from "@/features/editor/load-editor-data";
import { useBoardLock } from "@/features/editor/use-board-lock";
import { markOpened } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import { useTheme } from "@/lib/theme";

function EditorLoading() {
  return (
    <main className="grid h-full place-content-center gap-3 text-center" aria-busy>
      <Loader2 className="mx-auto animate-spin text-fg-subtle" size={20} strokeWidth={1.75} aria-hidden />
      <p className="font-mono text-mono text-fg-subtle">Abriendo tablero…</p>
    </main>
  );
}

/** Route `/b/:boardId` (lazy chunk with Excalidraw). */
export function EditorPage() {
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
  if (!exists) return <NotFound message="Este tablero no existe o está en la papelera." />;
  if (lock.state === "acquiring" || !loaded || loaded.key !== mountKey) return <EditorLoading />;
  if (!loaded.data) return <NotFound message="No se pudo cargar el contenido de este tablero." />;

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
