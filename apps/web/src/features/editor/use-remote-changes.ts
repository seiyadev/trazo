import { useEffect, useRef } from "react";

import { getFileRecords } from "@/lib/db/files";
import { db } from "@/lib/db/schema";
import type { BoardId } from "@/lib/db/types";
import { CaptureUpdateAction, reconcileWithRemote } from "@/lib/excalidraw/adapter";
import { pickPersistedAppState, samePersistedAppState, toBinaryFiles } from "@/lib/excalidraw/scene-utils";
import type { ExcalidrawElement, ExcalidrawImperativeAPI } from "@/lib/excalidraw/types";
import { subscribe } from "@/lib/sync/channel";

/**
 * Lleva al editor abierto lo que el sync escribió en la escena guardada. Una lápida remota se
 * aplica sobre el elemento local (solo cambian `isDeleted`, versión y nonce); sin elemento
 * local no hay nada que borrar. El guardado posterior no sube nada: las versiones ya coinciden.
 */
async function reconcileEditor(api: ExcalidrawImperativeAPI, boardId: BoardId, isActive: () => boolean) {
  const [scene, tombstones] = await Promise.all([
    db.scenes.get(boardId),
    db.tombstones.where("boardId").equals(boardId).toArray(),
  ]);
  if (!scene || !isActive()) return;

  const local = api.getSceneElementsIncludingDeleted();
  const byId = new Map(local.map((element) => [element.id, element]));
  const remoteDeletes = tombstones.flatMap((record) => {
    const current = byId.get(record.id);
    if (!current) return [];
    return [{ ...current, isDeleted: true, version: record.element.version, versionNonce: record.element.versionNonce }];
  });
  const remote = [...scene.elements, ...remoteDeletes] as ExcalidrawElement[];
  const reconciled = reconcileWithRemote(local, remote, api.getAppState());
  const elementsChanged = reconciled.length !== local.length || reconciled.some((element, i) => element !== local[i]);

  const current = pickPersistedAppState(api.getAppState());
  const appStateChanged = !samePersistedAppState(current, scene.appState);
  if (elementsChanged || appStateChanged) {
    api.updateScene({
      elements: elementsChanged ? reconciled : undefined,
      appState: appStateChanged ? { ...api.getAppState(), ...scene.appState } : undefined,
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }

  const loaded = api.getFiles();
  const missing = scene.fileIds.filter((id) => !loaded[id]);
  const records = await getFileRecords(missing);
  if (records.length && isActive()) api.addFiles(await toBinaryFiles(records));
}

export function useRemoteChanges(
  api: ExcalidrawImperativeAPI | null,
  boardId: BoardId,
  handlers: { onLibraryChanged: () => void; onPurged: () => void },
) {
  // Los handlers cambian con cada render del tablero; la suscripción no debe reiniciarse por eso
  // (cancelaría una reconciliación en curso justo cuando el pull actualizó el tablero).
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!api) return;
    let active = true;
    let queue = Promise.resolve();
    const isActive = () => active;
    const unsubscribe = subscribe((message) => {
      if (message.type === "scene-changed" && message.boardId === boardId) {
        // En serie: dos avisos seguidos no deben reconciliar sobre una lectura vieja.
        queue = queue
          .then(() => reconcileEditor(api, boardId, isActive))
          .catch((error: unknown) => console.warn("[trazo] remote reconcile failed", error));
      } else if (message.type === "library-changed") {
        handlersRef.current.onLibraryChanged();
      } else if (message.type === "board-purged" && message.boardId === boardId) {
        handlersRef.current.onPurged();
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [api, boardId]);
}
