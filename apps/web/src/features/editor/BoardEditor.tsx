import { ArrowLeft, PenLine, Pencil, Radio, Share2, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useNavigate } from "react-router";

import { dashboardUrl, rememberOpenedBoard } from "@/app/return-store";
import { Isologo } from "@/components/brand/logo";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { dismissToast, toast } from "@/components/ui/toast";
import { RenameBoardDialog } from "@/features/boards/RenameBoardDialog";
import { EditorTopBar } from "@/features/editor/EditorTopBar";
import { PenSettingsDialog } from "@/features/editor/PenSettingsDialog";
import { RailRow } from "@/features/editor/RailRow";
import { useCanvasViewport } from "@/features/editor/use-canvas-viewport";
import { useExcalidrawLayoutRefresh } from "@/features/editor/use-excalidraw-layout-refresh";
import { useRemoteChanges } from "@/features/editor/use-remote-changes";
import { usePenInput } from "@/features/editor/use-pen-input";
import { useRailLayout } from "@/features/editor/use-rail-layout";
import type { EditorData } from "@/features/editor/load-editor-data";
import { LiveRoomDialog } from "@/features/room/LiveRoomDialog";
import { RoomPresence } from "@/features/room/RoomPresence";
import { useOwnerRoom } from "@/features/room/use-owner-room";
import { useDeviceSettings } from "@/features/settings/use-device-settings";
import { saveSceneCopy } from "@/features/share/save-copy";
import { ShareBoardDialog } from "@/features/share/ShareBoardDialog";
import { EXCALIDRAW_LANG, getMessages, restoreDocumentLanguage, useLocale, useT } from "@/i18n";
import { cn } from "@/lib/cn";
import { APP_NAME, FREEDRAW_WARN_THRESHOLD } from "@/lib/constants";
import { registerFlushBeforeClose } from "@/lib/db/close-guard";
import { loadLibraryItems, saveLibraryFromEditor, updateDeviceSettings } from "@/lib/db/meta";
import type { Board } from "@/lib/db/types";
import {
  Excalidraw,
  MainMenu,
  nonDeletedElements,
  renderThumbnail,
  sceneHash,
  useHandleLibrary,
  WelcomeScreen,
} from "@/lib/excalidraw/adapter";
import { createEditorCommands } from "@/lib/excalidraw/commands";
import { SaveController, type SaveStatus } from "@/lib/excalidraw/save-controller";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
  LibraryItems,
  OrderedExcalidrawElement,
} from "@/lib/excalidraw/types";
import { type PenFlags, reconcilePenFlags } from "@/lib/pen/pen-flags";
import { useTheme } from "@/lib/theme";

/**
 * Biblioteca de un editor: recuerda qué cargó para que el guardado sea un merge a tres bandas
 * (un editor con la biblioteca vieja no borra lo que llegó por sync).
 */
function createLibraryAdapter() {
  let loaded = new Set<string>();
  const remember = (items: LibraryItems) => {
    loaded = new Set(items.map((item) => item.id));
  };
  return {
    remember,
    load: async () => {
      const libraryItems = await loadLibraryItems();
      remember(libraryItems);
      return { libraryItems };
    },
    save: async ({ libraryItems }: { libraryItems: LibraryItems }) => {
      await saveLibraryFromEditor(loaded, libraryItems);
      remember(libraryItems);
    },
  };
}

const UI_OPTIONS: ExcalidrawProps["UIOptions"] = {
  canvasActions: {
    // La importación vive en el dashboard; todo tablero se guarda automáticamente (sin "guardar en archivo").
    loadScene: false,
    saveToActiveFile: false,
    export: { saveFileToDisk: true },
    toggleTheme: true,
  },
};

/** Toasts de la app (no `setToast` de Excalidraw): traducidos, con rol y anuncio para lectores de pantalla. */
function showFreedrawNotice(count: number) {
  toast({ title: getMessages().editor.heavy(count), variant: "warning" });
}

const SAVED_TOAST_MS = 1500;

/**
 * Otro dispositivo borró definitivamente este tablero: se borra aquí al cerrar el editor.
 * Mientras tanto se puede guardar lo que se ve como un tablero nuevo.
 */
function showPurgedNotice(
  board: Board,
  apiRef: React.RefObject<ExcalidrawImperativeAPI | null>,
  navigate: ReturnType<typeof useNavigate>,
) {
  const t = getMessages();
  const saveCopy = async () => {
    const api = apiRef.current;
    if (!api) return;
    const copy = await saveSceneCopy(api, t.board.copyOf(board.title));
    toast({ title: t.sync.copySaved, variant: "success" });
    navigate(`/b/${copy.id}`);
  };
  toast({
    title: t.sync.purgedTitle,
    description: t.sync.purgedDetail,
    variant: "warning",
    duration: Infinity,
    persistent: true,
    action: { label: t.sync.saveCopy, onClick: () => void saveCopy(), altText: t.sync.saveCopy },
  });
}

/**
 * Un error de guardado se avisa una vez con un toast persistente y "Reintentar"; al recuperarse se
 * confirma. Mientras haya cambios sin guardar, cerrar la pestaña pide confirmación al navegador.
 */
function useSaveErrorNotice(status: SaveStatus, retry: () => void) {
  const toastId = useRef<string | null>(null);

  useEffect(() => {
    const t = getMessages();
    if (status === "error" && !toastId.current) {
      toastId.current = toast({
        title: t.editor.saveFailed,
        description: t.editor.saveFailedDetail,
        variant: "error",
        duration: Infinity,
        persistent: true,
        action: { label: t.common.retry, onClick: retry, altText: t.common.retry },
      });
    } else if (status === "saved" && toastId.current) {
      dismissToast(toastId.current);
      toastId.current = null;
      toast({ title: t.editor.saveRecovered, variant: "success" });
    }
  }, [status, retry]);

  useEffect(() => {
    if (status !== "error") return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [status]);

  useEffect(
    () => () => {
      if (toastId.current) dismissToast(toastId.current);
    },
    [],
  );
}

interface BoardEditorProps {
  board: Board;
  data: EditorData;
  readOnly: boolean;
  onTakeOver: () => void;
  setBeforeRelease: (fn: () => Promise<void>) => void;
}

export function BoardEditor({ board, data, readOnly, onTakeOver, setBeforeRelease }: BoardEditorProps) {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const themeMode = useTheme((state) => state.mode);
  const theme = useTheme((state) => state.resolved);
  const setThemeMode = useTheme((state) => state.setMode);

  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  // Para callbacks asíncronos (el controlador de guardado): siempre la API más reciente.
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [renameOpen, setRenameOpen] = useState(false);
  const [penSettingsOpen, setPenSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [penMode, setPenMode] = useState(data.device.penMode);
  const controllerRef = useRef<SaveController | null>(null);
  const penFlagsRef = useRef<PenFlags>(data.device);

  // Ajustes en vivo: cambiarlos desde el menú del editor aplica sin recargar.
  const deviceSettings = useDeviceSettings() ?? data.device;
  const penInputOptions = useMemo(
    () => ({ oneFingerPan: deviceSettings.oneFingerPan, hoverPreview: deviceSettings.penHoverPreview }),
    [deviceSettings.oneFingerPan, deviceSettings.penHoverPreview],
  );
  const hoverOverlayRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useExcalidrawLayoutRefresh(api, mainRef);

  useCanvasViewport(!renameOpen && !penSettingsOpen && !shareOpen && !roomOpen);
  usePenInput(api, penInputOptions, hoverOverlayRef);
  const libraryAdapter = useMemo(() => createLibraryAdapter(), []);
  useHandleLibrary({ excalidrawAPI: api, adapter: libraryAdapter });

  const onLibraryChanged = useCallback(() => {
    void loadLibraryItems().then((items) => {
      libraryAdapter.remember(items);
      void apiRef.current?.updateLibrary({ libraryItems: items, merge: false });
    });
  }, [libraryAdapter]);
  const onPurged = useCallback(() => showPurgedNotice(board, apiRef, navigate), [board, navigate]);
  useRemoteChanges(api, board.id, { onLibraryChanged, onPurged });
  const commands = useMemo(() => (api ? createEditorCommands(api) : null), [api]);
  // Otra pestaña con el tablero (solo lectura) no entra: la sala la lleva la que edita.
  const liveRoom = useOwnerRoom(board.id, api, !readOnly);
  const { onSceneChange: sendToRoom } = liveRoom;

  // Ciclo de vida del autoguardado: un controlador por montaje, con flush cuando la pestaña se oculta,
  // la página se descarga, cambia la ruta u otra pestaña toma el tablero.
  useEffect(() => {
    if (readOnly) return;
    const controller = new SaveController({
      boardId: board.id,
      hash: sceneHash,
      nonDeleted: nonDeletedElements,
      renderThumbnail,
      initial: data.baseline,
      onStatus: setStatus,
      onFreedrawWarning: showFreedrawNotice,
    });
    controllerRef.current = controller;
    setBeforeRelease(() => controller.dispose());
    // Si otra pestaña actualiza el esquema de IndexedDB, lo pendiente se escribe antes de cerrar.
    const unregisterFlush = registerFlushBeforeClose(() => controller.flush({ final: true }));

    const flushFinal = () => void controller.flush({ final: true });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushFinal();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flushFinal);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flushFinal);
      unregisterFlush();
      if (controllerRef.current === controller) controllerRef.current = null;
      setBeforeRelease(async () => {});
      void controller.dispose();
    };
  }, [board.id, data, readOnly, setBeforeRelease]);

  // Los tableros que ya son pesados avisan una sola vez al abrirse.
  useEffect(() => {
    if (api && !readOnly && data.baseline.freedrawCount >= FREEDRAW_WARN_THRESHOLD) {
      showFreedrawNotice(data.baseline.freedrawCount);
    }
  }, [api, data, readOnly]);

  // Cmd/Ctrl+S: el tablero se guarda solo; guarda de inmediato en lugar de la exportación de Excalidraw.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();
      void controllerRef.current?.flush().then(() => {
        if (controllerRef.current?.getStatus() !== "error") {
          toast({ title: getMessages().editor.status.saved, variant: "success", duration: SAVED_TOAST_MS });
        }
      });
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);

  const retrySave = useCallback(() => void controllerRef.current?.flush(), []);
  useSaveErrorNotice(status, retrySave);

  // Salir con cambios sin guardar (botón, menú, gesto atrás del navegador) pide confirmación.
  const blocker = useBlocker(status === "error");

  // Al volver al dashboard, el foco regresa a la tarjeta de este tablero.
  useEffect(() => rememberOpenedBoard(board.id), [board.id]);
  useEffect(() => restoreDocumentLanguage, []);

  useEffect(() => {
    document.title = t.common.pageTitle(board.title);
    return () => {
      document.title = APP_NAME;
    };
  }, [board.title, t]);

  const handleChange = useCallback(
    (elements: readonly OrderedExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      controllerRef.current?.handleChange(elements, appState, files);
      sendToRoom(elements, appState, files);

      // Tema cambiado dentro de Excalidraw (Alt+Shift+D): pasa a ser el tema de la app.
      const themeState = useTheme.getState();
      if (appState.theme !== themeState.resolved) themeState.setMode(appState.theme);

      // El modo lápiz es una preferencia del dispositivo (Excalidraw no la persiste).
      const { persist, restoreDetected } = reconcilePenFlags(penFlagsRef.current, appState);
      if (restoreDetected) {
        queueMicrotask(() => apiRef.current?.updateScene({ appState: { penDetected: true } }));
      }
      if (persist) {
        penFlagsRef.current = persist;
        setPenMode(persist.penMode);
        if (!readOnly) void updateDeviceSettings(persist);
      }
    },
    [readOnly, sendToRoom],
  );

  // Vuelve a la vista del dashboard de la que se vino (carpeta, filtros, búsqueda).
  const goHome = useCallback(() => navigate(dashboardUrl()), [navigate]);

  const inRoom = liveRoom.room !== null;
  const rail = useRailLayout(inRoom);
  const { follow } = liveRoom;
  const topBar = useMemo(
    () => (
      <EditorTopBar
        title={board.title}
        status={readOnly ? "readonly" : status}
        layout={rail}
        onBack={goHome}
        onRename={readOnly ? undefined : () => setRenameOpen(true)}
        room={inRoom ? <RoomPresence state={liveRoom.state} layout={rail} onFollow={follow} /> : null}
      />
    ),
    [board.title, readOnly, status, rail, goHome, inRoom, liveRoom.state, follow],
  );
  // Junto a las herramientas solo si cabe; si no, va en su fila (RailRow) más abajo.
  const renderTopRightUI = useCallback(() => (rail.placement === "toolbar" ? topBar : null), [rail.placement, topBar]);

  return (
    <main
      ref={mainRef}
      className="relative h-full w-full"
      data-testid="board-editor"
      data-rail={rail.placement}
      data-rail-labels={rail.labels}
    >
      <h1 className="sr-only">{board.title}</h1>
      <Excalidraw
        excalidrawAPI={(instance) => {
          apiRef.current = instance;
          setApi(instance);
        }}
        initialData={data.initialData}
        onChange={handleChange}
        name={board.title}
        langCode={EXCALIDRAW_LANG[locale]}
        theme={theme}
        viewModeEnabled={readOnly}
        UIOptions={UI_OPTIONS}
        renderTopRightUI={renderTopRightUI}
        autoFocus
        handleKeyboardGlobally
        aiEnabled={false}
        isCollaborating={liveRoom.room !== null}
        onPointerUpdate={liveRoom.room ? liveRoom.onPointerUpdate : undefined}
      >
        <MainMenu>
          <MainMenu.Item icon={<ArrowLeft size={16} strokeWidth={1.75} />} onSelect={goHome}>
            {t.common.boards}
          </MainMenu.Item>
          {readOnly ? null : (
            <MainMenu.Item icon={<Pencil size={16} strokeWidth={1.75} />} onSelect={() => setRenameOpen(true)}>
              {t.editor.renameMenu}
            </MainMenu.Item>
          )}
          <MainMenu.Item icon={<Share2 size={16} strokeWidth={1.75} />} onSelect={() => setShareOpen(true)}>
            {t.share.menu}
          </MainMenu.Item>
          {readOnly ? null : (
            <MainMenu.Item icon={<Radio size={16} strokeWidth={1.75} />} onSelect={() => setRoomOpen(true)}>
              {t.room.menu}
            </MainMenu.Item>
          )}
          <MainMenu.Separator />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          {readOnly ? null : <MainMenu.DefaultItems.ClearCanvas />}
          <MainMenu.Separator />
          {readOnly ? null : (
            <MainMenu.Item
              icon={<PenLine size={16} strokeWidth={1.75} />}
              onSelect={() => commands?.togglePenMode()}
            >
              {penMode ? t.editor.penOff : t.editor.penOn}
            </MainMenu.Item>
          )}
          {readOnly ? null : (
            <MainMenu.Item
              icon={<SlidersHorizontal size={16} strokeWidth={1.75} />}
              onSelect={() => setPenSettingsOpen(true)}
            >
              {t.editor.penSettings}
            </MainMenu.Item>
          )}
          <MainMenu.DefaultItems.ToggleTheme
            allowSystemTheme
            theme={themeMode === "auto" ? "system" : themeMode}
            onSelect={(next) => setThemeMode(next === "system" ? "auto" : next)}
          />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
        <WelcomeScreen>
          <WelcomeScreen.Hints.MenuHint />
          <WelcomeScreen.Hints.ToolbarHint />
          <WelcomeScreen.Hints.HelpHint />
          <WelcomeScreen.Center>
            <WelcomeScreen.Center.Logo>
              <Isologo className="h-12" />
            </WelcomeScreen.Center.Logo>
            <WelcomeScreen.Center.Heading>{t.editor.welcome}</WelcomeScreen.Center.Heading>
            <WelcomeScreen.Center.Menu>
              <WelcomeScreen.Center.MenuItemHelp />
            </WelcomeScreen.Center.Menu>
          </WelcomeScreen.Center>
        </WelcomeScreen>
        {rail.placement === "row" ? <RailRow>{topBar}</RailRow> : null}
      </Excalidraw>

      {/* Vista previa del trazo con el lápiz en hover: la posiciona usePenInput fuera de React. */}
      <div
        ref={hoverOverlayRef}
        hidden
        aria-hidden
        data-testid="pen-hover-preview"
        className={cn(
          "pointer-events-none fixed top-0 left-0 z-(--z-raised) rounded-full",
          // El canvas oscuro de Excalidraw invierte los colores: la vista previa debe coincidir.
          theme === "dark" && "excalidraw-dark-filter",
        )}
      />

      {readOnly ? (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-(--z-sticky) flex justify-center px-4">
          <div
            role="status"
            className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-2xl border border-border-strong bg-bg-elevated px-4 py-2 shadow-md"
          >
            <span className="text-body-sm text-fg-default">{t.editor.readonlyNotice}</span>
            <Button size="sm" onClick={onTakeOver}>
              {t.editor.takeOver}
            </Button>
          </div>
        </div>
      ) : null}

      <RenameBoardDialog boardId={board.id} title={board.title} open={renameOpen} onOpenChange={setRenameOpen} />
      <PenSettingsDialog open={penSettingsOpen} onOpenChange={setPenSettingsOpen} />
      <ShareBoardDialog boardId={board.id} open={shareOpen} onOpenChange={setShareOpen} />
      <LiveRoomDialog
        boardId={board.id}
        open={roomOpen}
        onOpenChange={setRoomOpen}
        room={liveRoom.room}
        loading={liveRoom.loading}
        state={liveRoom.state}
        onRoomChange={liveRoom.setRoom}
      />
      <AlertDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.editor.leaveTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.editor.leaveDetail}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction variant="danger" onClick={() => blocker.proceed?.()}>
              {t.editor.leaveConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
