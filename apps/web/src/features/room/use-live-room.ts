import { compareElementOrder, type SyncElement } from "@trazo/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchRoomFile, type RoomAccess, uploadRoomFile } from "@/lib/api/rooms";
import { CaptureUpdateAction, reconcileWithRemote, restoreRemoteElements } from "@/lib/excalidraw/adapter";
import type { BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawProps } from "@/lib/excalidraw/types";
import { Collaborators } from "@/lib/room/collaborators";
import type { Identity } from "@/lib/room/identity";
import { RoomFiles } from "@/lib/room/room-files";
import { type RoomEnd, RoomSession, type Snapshot } from "@/lib/room/room-session";

export type LiveRoomPhase = "connecting" | "live" | "reconnecting" | "ended";

export interface LiveRoomState {
  phase: LiveRoomPhase;
  /** Los demás en la sala (sin contarse a sí mismo). */
  peers: number;
  end: RoomEnd | null;
}

interface LiveRoomOptions {
  /** `null`: sin sala (no conecta). */
  access: RoomAccess | null;
  identity: Identity;
  api: ExcalidrawImperativeAPI | null;
  onSnapshot?: (snapshot: Snapshot) => void;
  onEnd?: (reason: RoomEnd) => void;
}

type PointerPayload = Parameters<NonNullable<ExcalidrawProps["onPointerUpdate"]>>[0];

const INITIAL: LiveRoomState = { phase: "connecting", peers: 0, end: null };

/** Estado de una sala concreta: al cambiar de sala, lo de la anterior no cuenta. */
type KeyedState = LiveRoomState & { roomId: string | null };

/** Elementos de la sala → elementos del editor, en orden de canvas (restore no reasigna índices). */
function toEditorElements(elements: readonly SyncElement[]) {
  return restoreRemoteElements([...elements].sort(compareElementOrder));
}

/**
 * Conecta el editor a una sala: aplica lo que llega (con la reconciliación de Excalidraw), manda
 * lo que cambia, muestra a los demás como colaboradores y mueve las imágenes por la API de la sala.
 */
export function useLiveRoom({ access, identity, api, onSnapshot, onEnd }: LiveRoomOptions) {
  const [keyed, setKeyed] = useState<KeyedState>({ ...INITIAL, roomId: null });
  const apiRef = useRef(api);
  const sessionRef = useRef<RoomSession | null>(null);
  const filesRef = useRef<RoomFiles | null>(null);
  const pendingRef = useRef<SyncElement[][]>([]);
  /** Imágenes del último cambio: la sesión manda con retraso y sube las de lo que salió. */
  const latestFilesRef = useRef<BinaryFiles>({});
  const handlersRef = useRef({ onSnapshot, onEnd });
  useEffect(() => {
    handlersRef.current = { onSnapshot, onEnd };
  });

  const applyRemote = useCallback((elements: SyncElement[]) => {
    const editor = apiRef.current;
    if (!editor) {
      pendingRef.current.push(elements);
      return;
    }
    const local = editor.getSceneElementsIncludingDeleted();
    const merged = reconcileWithRemote(local, toEditorElements(elements), editor.getAppState());
    editor.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
    filesRef.current?.load(elements, (id) => Boolean(editor.getFiles()[id]));
  }, []);

  const sendScene = useCallback((elements: readonly SyncElement[], files: BinaryFiles) => {
    latestFilesRef.current = files;
    sessionRef.current?.sendScene(elements);
  }, []);

  useEffect(() => {
    apiRef.current = api;
    if (!api || pendingRef.current.length === 0) return;
    const pending = pendingRef.current.splice(0);
    for (const elements of pending) applyRemote(elements);
  }, [api, applyRemote]);

  const accessId = access?.id ?? null;
  const accessToken = access?.token ?? null;

  useEffect(() => {
    if (!accessId || !accessToken) return;
    const room = { id: accessId, token: accessToken };
    const collaborators = new Collaborators();
    let selfId: string | null = null;
    const showCollaborators = () => apiRef.current?.updateScene({ collaborators: collaborators.toMap() });
    const files = new RoomFiles(
      { fetch: (id) => fetchRoomFile(room, id), upload: (id, blob) => uploadRoomFile(room, id, blob) },
      (file) => apiRef.current?.addFiles([file]),
    );
    filesRef.current = files;
    const setState = (patch: Partial<LiveRoomState>) =>
      setKeyed((current) => ({ ...(current.roomId === room.id ? current : INITIAL), ...patch, roomId: room.id }));

    const session = new RoomSession({
      roomId: room.id,
      token: room.token,
      identity,
      handlers: {
        onSnapshot: (snapshot) => {
          selfId = snapshot.you.id;
          collaborators.setPeers(snapshot.peers, selfId);
          handlersRef.current.onSnapshot?.(snapshot);
          applyRemote(snapshot.elements);
          // Lo que se hizo aquí y la sala no tiene (p. ej. sin conexión) sube ahora.
          const editor = apiRef.current;
          if (editor) sendScene(editor.getSceneElementsIncludingDeleted(), editor.getFiles());
          showCollaborators();
          setState({ phase: "live", peers: collaborators.count(), end: null });
        },
        onElements: applyRemote,
        onPeers: (peers) => {
          collaborators.setPeers(peers, selfId);
          showCollaborators();
          setState({ peers: collaborators.count() });
        },
        onPointer: (peerId, pointer, button) => {
          if (collaborators.setPointer(peerId, pointer, button)) showCollaborators();
        },
        onConnection: (connected) => {
          if (!connected) setState({ phase: "reconnecting" });
        },
        onSent: (sent) => files.upload(sent, latestFilesRef.current),
        onEnd: (reason) => {
          collaborators.setPeers([], selfId);
          showCollaborators();
          setState({ phase: "ended", peers: 0, end: reason });
          handlersRef.current.onEnd?.(reason);
        },
      },
    });
    sessionRef.current = session;

    return () => {
      session.stop();
      files.stop();
      if (sessionRef.current === session) sessionRef.current = null;
      if (filesRef.current === files) filesRef.current = null;
      pendingRef.current = [];
      apiRef.current?.updateScene({ collaborators: new Map() });
    };
  }, [accessId, accessToken, identity, applyRemote, sendScene]);

  const onSceneChange = useCallback(
    (elements: readonly SyncElement[], files: BinaryFiles) => sendScene(elements, files),
    [sendScene],
  );
  const onPointerUpdate = useCallback((payload: PointerPayload) => {
    sessionRef.current?.sendPointer(
      { x: payload.pointer.x, y: payload.pointer.y, tool: payload.pointer.tool },
      payload.button,
    );
  }, []);

  const state = useMemo<LiveRoomState>(
    () => (accessId && keyed.roomId === accessId ? { phase: keyed.phase, peers: keyed.peers, end: keyed.end } : INITIAL),
    [accessId, keyed],
  );
  return { state, onSceneChange, onPointerUpdate };
}
