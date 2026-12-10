import { createBoardFromScene } from "@/lib/db/boards";
import type { Board } from "@/lib/db/types";
import { sceneHash } from "@/lib/excalidraw/adapter";
import { pickPersistedAppState, toFileRecords } from "@/lib/excalidraw/scene-utils";
import type { ExcalidrawImperativeAPI } from "@/lib/excalidraw/types";
import { collectFileIds } from "@/lib/search";

/** Lo que muestra el editor (de otra persona o de una sala) → un tablero nuevo, propio y local. */
export async function saveSceneCopy(api: ExcalidrawImperativeAPI, title: string): Promise<Board> {
  const elements = api.getSceneElements();
  return createBoardFromScene({
    title,
    elements,
    appState: pickPersistedAppState(api.getAppState()),
    files: await toFileRecords(api.getFiles(), collectFileIds(elements)),
    sceneHash: sceneHash(elements),
  });
}
