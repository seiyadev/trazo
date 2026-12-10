import { compareElementOrder, type Presence, ROOM_MAX_SELECTION, type SyncElement } from "@trazo/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchRoomFile, type RoomAccess, uploadRoomFile } from "@/lib/api/rooms";
import type { AppErrorCode } from "@/lib/errors";
import {
  CaptureUpdateAction,
  markDeleted,
  reconcileWithRemote,
  restoreRemoteElements,
  viewportForBounds,
  visibleBounds,
} from "@/lib/excalidraw/adapter";
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawProps, SocketId } from "@/lib/excalidraw/types";
import { Collaborators } from "@/lib/room/collaborators";
import { imageElementIds, imageFileIds } from "@/lib/room/guest-images";
import type { Identity } from "@/lib/room/identity";
import { IdleTracker } from "@/lib/room/idle";
import { memberOf, type RoomMember, sameMembers } from "@/lib/room/members";
import { RoomFiles } from "@/lib/room/room-files";
import { INITIAL_PRESENCE, type RoomEnd, RoomSession, type Snapshot } from "@/lib/room/room-session";
import { uploadFile } from "@/lib/sync/files";
import { apiTransport } from "@/lib/sync/transport";

export type LiveRoomPhase = "connecting" | "live" | "reconnecting" | "ended";

export interface LiveRoomState {
  phase: LiveRoomPhase;
  /** Los demás en la sala (sin contarse a sí mismo), en orden de llegada. */
  members: readonly RoomMember[];
  /** Quien está aquí, como lo ven los demás; `null` hasta el primer snapshot. */
  self: RoomMember | null;
  /** Id de quien se sigue (su vista mueve la propia), o `null`. */
  following: string | null;
  end: RoomEnd | null;
  /** Se pueden agregar imágenes: el dueño siempre; un invitado, si el dueño lo permite. */
  imagesAllowed: boolean;
}

interface LiveRoomOptions {
  /** `null`: sin sala (no conecta). */
  access: RoomAccess | null;
  identity: Identity;
  api: ExcalidrawImperativeAPI | null;
  onSnapshot?: (snapshot: Snapshot) => void;
  /** Una imagen agregada aquí no se compartió (apagadas, cuota llena o formato). */
  onImageRejected?: (code: AppErrorCode) => void;
  onEnd?: (reason: RoomEnd) => void;
}

type PointerPayload = Parameters<NonNullable<ExcalidrawProps["onPointerUpdate"]>>[0];

const INITIAL: LiveRoomState = { phase: "connecting", members: [], self: null, following: null, end: null, imagesAllowed: false };

/** Estado de una sala concreta: al cambiar de sala, lo de la anterior no cuenta. */
type KeyedState = LiveRoomState & { roomId: string | null };

/** Eventos que cuentan como actividad para la presencia (`idle` tras un rato sin ninguno). */
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

/** Selección del editor en el formato del protocolo: ordenada y con tope. */
function selectionOf(appState: AppState): string[] {
  return Object.keys(appState.selectedElementIds).sort().slice(0, ROOM_MAX_SELECTION);
}

/** Elementos de la sala → elementos del editor, en orden de canvas (restore no reasigna índices). */
function toEditorElements(elements: readonly SyncElement[]) {
  return restoreRemoteElements([...elements].sort(compareElementOrder));
}

/**
 * Conecta el editor a una sala: aplica lo que llega (con la reconciliación de Excalidraw), manda
 * lo que cambia, muestra a los demás como colaboradores y mueve las imágenes por la API de la sala.
 */
export function useLiveRoom({ access, identity, api, onSnapshot, onEnd, onImageRejected }: LiveRoomOptions) {
  const [keyed, setKeyed] = useState<KeyedState>({ ...INITIAL, roomId: null });
  const apiRef = useRef(api);
  const sessionRef = useRef<RoomSession | null>(null);
  const filesRef = useRef<RoomFiles | null>(null);
  const collaboratorsRef = useRef<Collaborators | null>(null);
  const pendingRef = useRef<SyncElement[][]>([]);
  /** Imágenes del último cambio: la sesión manda con retraso y sube las de lo que salió. */
  const latestFilesRef = useRef<BinaryFiles>({});
  /** Presencia propia (selección + actividad) y la última selección vista, para no recalcularla. */
  const presenceRef = useRef<Presence>(INITIAL_PRESENCE);
  const selectionRef = useRef<AppState["selectedElementIds"] | null>(null);
  /** Quién es aquí: el dueño sube con su cuenta; un invitado sin permiso no comparte imágenes nuevas. */
  const ownerRef = useRef(false);
  const blockImagesRef = useRef(false);
  /** Archivos que la sala ya tiene (recibidos o enviados): usarlos de nuevo no sube nada. */
  const roomFileIdsRef = useRef(new Set<string>());
  /** Imágenes agregadas aquí sin permiso: se quitaron del lienzo y nunca salen hacia la sala. */
  const blockedRef = useRef(new Set<string>());
  const handlersRef = useRef({ onSnapshot, onEnd, onImageRejected });
  useEffect(() => {
    handlersRef.current = { onSnapshot, onEnd, onImageRejected };
  });

  const applyRemote = useCallback((elements: SyncElement[]) => {
    for (const fileId of imageFileIds(elements)) roomFileIdsRef.current.add(fileId);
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
    const blocked = blockedRef.current;
    sessionRef.current?.sendScene(blocked.size === 0 ? elements : elements.filter((element) => !blocked.has(element.id)));
  }, []);

  /** Quita del lienzo propio las imágenes cuyo archivo cumple `matches`; devuelve sus ids. */
  const removeImages = useCallback((matches: (fileId: string) => boolean): string[] => {
    const editor = apiRef.current;
    if (!editor) return [];
    const scene = editor.getSceneElementsIncludingDeleted();
    const ids = imageElementIds(scene, matches);
    if (ids.length > 0) editor.updateScene({ elements: markDeleted(scene, new Set(ids)), captureUpdate: CaptureUpdateAction.NEVER });
    return ids;
  }, []);

  const updatePresence = useCallback((patch: Partial<Presence>) => {
    presenceRef.current = { ...presenceRef.current, ...patch };
    sessionRef.current?.sendPresence(presenceRef.current);
  }, []);

  // Seguir a alguien (desde la lista de la sala) lo decide Excalidraw: también lo suelta si esa
  // persona se va o si aquí se mueve la vista. La sala avisa a quien se sigue (el prop
  // `onUserFollow` no se llama en 0.18.1; solo la suscripción imperativa).
  useEffect(() => {
    if (!api) return;
    return api.onUserFollow(({ userToFollow, action }) => {
      const id = userToFollow.socketId;
      if (action === "FOLLOW") sessionRef.current?.follow(id);
      else sessionRef.current?.unfollow(id);
      setKeyed((current) => {
        const following = action === "FOLLOW" ? id : current.following === id ? null : current.following;
        return following === current.following ? current : { ...current, following };
      });
    });
  }, [api]);

  /** Empieza a seguir a `member` (o deja de seguir con `null`). */
  const follow = useCallback((member: RoomMember | null) => {
    const userToFollow = member ? { socketId: member.id as SocketId, username: member.name } : null;
    apiRef.current?.updateScene({ appState: { userToFollow }, captureUpdate: CaptureUpdateAction.NEVER });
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
    collaboratorsRef.current = collaborators;
    let selfId: string | null = null;
    const showCollaborators = () => apiRef.current?.updateScene({ collaborators: collaborators.toMap() });
    const files = new RoomFiles(
      {
        fetch: (id) => fetchRoomFile(room, id),
        // El dueño sube con su cuenta (sin cuota de invitados); un invitado, con el token de la sala.
        upload: async (id, blob) =>
          ownerRef.current ? uploadFile(apiTransport, id, blob.type, await blob.arrayBuffer()) : uploadRoomFile(room, id, blob),
      },
      (file) => apiRef.current?.addFiles([file]),
      (fileId, code) => {
        removeImages((id) => id === fileId);
        handlersRef.current.onImageRejected?.(code);
      },
    );
    filesRef.current = files;
    const setState = (patch: Partial<LiveRoomState>) =>
      setKeyed((current) => ({ ...(current.roomId === room.id ? current : INITIAL), ...patch, roomId: room.id }));
    /** La lista de la barra solo cambia si cambió alguien o su presencia, no por cada selección. */
    const showMembers = () => {
      const members = collaborators.members();
      setKeyed((current) =>
        current.roomId === room.id && sameMembers(current.members, members)
          ? current
          : { ...(current.roomId === room.id ? current : INITIAL), members, roomId: room.id },
      );
    };
    /** Lo que la sala permite a quien está aquí; devuelve si puede agregar imágenes. */
    const applyGuestImages = (guestImages: boolean) => {
      blockImagesRef.current = !ownerRef.current && !guestImages;
      return !blockImagesRef.current;
    };

    const session = new RoomSession({
      roomId: room.id,
      token: room.token,
      identity,
      handlers: {
        onSnapshot: (snapshot) => {
          selfId = snapshot.you.id;
          ownerRef.current = snapshot.you.isOwner;
          const imagesAllowed = applyGuestImages(snapshot.settings.guestImages);
          collaborators.setPeers(snapshot.peers, selfId);
          handlersRef.current.onSnapshot?.(snapshot);
          applyRemote(snapshot.elements);
          // Lo que se hizo aquí y la sala no tiene (p. ej. sin conexión) sube ahora.
          const editor = apiRef.current;
          if (editor) sendScene(editor.getSceneElementsIncludingDeleted(), editor.getFiles());
          showCollaborators();
          setState({ phase: "live", members: collaborators.members(), self: memberOf(snapshot.you), end: null, imagesAllowed });
        },
        onElements: applyRemote,
        onPeers: (peers) => {
          collaborators.setPeers(peers, selfId);
          showCollaborators();
          showMembers();
        },
        onPointer: (peerId, pointer, button) => {
          if (collaborators.setPointer(peerId, pointer, button)) showCollaborators();
        },
        onPresence: (peerId, presence) => {
          if (!collaborators.setPresence(peerId, presence)) return;
          showCollaborators();
          showMembers();
        },
        onViewport: (bounds) => {
          const editor = apiRef.current;
          if (!editor) return;
          // Mover la vista con updateScene no corta el seguimiento (un paneo propio sí).
          editor.updateScene({
            appState: viewportForBounds(bounds, editor.getAppState()),
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        },
        onSettings: (settings) => setState({ imagesAllowed: applyGuestImages(settings.guestImages) }),
        onConnection: (connected) => {
          if (!connected) setState({ phase: "reconnecting" });
        },
        onSent: (sent) => {
          for (const fileId of imageFileIds(sent)) roomFileIdsRef.current.add(fileId);
          files.upload(sent, latestFilesRef.current);
        },
        onEnd: (reason) => {
          collaborators.setPeers([], selfId);
          showCollaborators();
          setState({ phase: "ended", members: [], following: null, end: reason });
          handlersRef.current.onEnd?.(reason);
        },
      },
    });
    sessionRef.current = session;
    presenceRef.current = INITIAL_PRESENCE;
    selectionRef.current = null;
    ownerRef.current = false;
    blockImagesRef.current = false;
    roomFileIdsRef.current = new Set();
    blockedRef.current = new Set();

    const idle = new IdleTracker((state) => updatePresence({ state }));
    const onActivity = () => idle.activity();
    const onVisibility = () => idle.visibility(document.visibilityState === "hidden");
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();

    return () => {
      idle.stop();
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      session.stop();
      files.stop();
      if (sessionRef.current === session) sessionRef.current = null;
      if (collaboratorsRef.current === collaborators) collaboratorsRef.current = null;
      if (filesRef.current === files) filesRef.current = null;
      pendingRef.current = [];
      blockImagesRef.current = false;
      apiRef.current?.updateScene({ collaborators: new Map() });
    };
  }, [accessId, accessToken, identity, applyRemote, sendScene, updatePresence, removeImages]);

  /** Un invitado sin permiso agregó una imagen (p. ej. pegó elementos de otro tablero): se quita y no sale. */
  const blockUnsharedImages = useCallback(() => {
    const blocked = removeImages((fileId) => !roomFileIdsRef.current.has(fileId));
    if (blocked.length === 0) return;
    for (const id of blocked) blockedRef.current.add(id);
    handlersRef.current.onImageRejected?.("room/images-off");
  }, [removeImages]);

  /** Cada cambio del editor: la escena, la selección (si cambió) y la vista para quien la sigue. */
  const onSceneChange = useCallback(
    (elements: readonly SyncElement[], appState: AppState, files: BinaryFiles) => {
      if (blockImagesRef.current) blockUnsharedImages();
      sendScene(elements, files);
      // Excalidraw arranca con su propio appState (sin colaboradores) aunque ya se le hayan dado:
      // el invitado lo monta después del snapshot. Se vuelven a pasar cuando no coinciden.
      const collaborators = collaboratorsRef.current;
      if (collaborators && appState.collaborators.size !== collaborators.count()) {
        apiRef.current?.updateScene({ collaborators: collaborators.toMap() });
      }
      if (appState.selectedElementIds !== selectionRef.current) {
        selectionRef.current = appState.selectedElementIds;
        updatePresence({ selectedElementIds: selectionOf(appState) });
      }
      sessionRef.current?.sendViewport(visibleBounds(appState));
    },
    [sendScene, updatePresence, blockUnsharedImages],
  );
  const onPointerUpdate = useCallback((payload: PointerPayload) => {
    sessionRef.current?.sendPointer(
      { x: payload.pointer.x, y: payload.pointer.y, tool: payload.pointer.tool },
      payload.button,
    );
  }, []);

  const state = useMemo<LiveRoomState>(
    () =>
      accessId && keyed.roomId === accessId
        ? {
            phase: keyed.phase,
            members: keyed.members,
            self: keyed.self,
            following: keyed.following,
            end: keyed.end,
            imagesAllowed: keyed.imagesAllowed,
          }
        : INITIAL,
    [accessId, keyed],
  );
  return { state, onSceneChange, onPointerUpdate, follow };
}
