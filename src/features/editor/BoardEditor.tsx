import { ArrowLeft, PenLine, Pencil, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { RenameBoardDialog } from "@/features/boards/RenameBoardDialog";
import { EditorTopBar } from "@/features/editor/EditorTopBar";
import { PenSettingsDialog } from "@/features/editor/PenSettingsDialog";
import { useCanvasViewport } from "@/features/editor/use-canvas-viewport";
import { usePenInput } from "@/features/editor/use-pen-input";
import type { EditorData } from "@/features/editor/load-editor-data";
import { useDeviceSettings } from "@/features/settings/use-device-settings";
import { cn } from "@/lib/cn";
import { APP_NAME, FREEDRAW_WARN_THRESHOLD } from "@/lib/constants";
import { loadLibraryItems, saveLibraryItems, updateDeviceSettings } from "@/lib/db/meta";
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

const LIBRARY_ADAPTER = {
  load: async () => ({ libraryItems: await loadLibraryItems() }),
  save: async ({ libraryItems }: { libraryItems: LibraryItems }) => {
    await saveLibraryItems(libraryItems);
  },
};

const UI_OPTIONS: ExcalidrawProps["UIOptions"] = {
  canvasActions: {
    // La importación vive en el dashboard; todo tablero se guarda automáticamente (sin "guardar en archivo").
    loadScene: false,
    saveToActiveFile: false,
    export: { saveFileToDisk: true },
    toggleTheme: true,
  },
};

function showFreedrawNotice(api: ExcalidrawImperativeAPI | null, count: number) {
  api?.setToast({
    message: `Este tablero tiene ${count} trazos a mano. Excalidraw se vuelve lento a partir de unos 1000: considera dividirlo en varios tableros.`,
    closable: true,
    duration: 10_000,
  });
}

interface BoardEditorProps {
  board: Board;
  data: EditorData;
  readOnly: boolean;
  onTakeOver: () => void;
  setBeforeRelease: (fn: () => Promise<void>) => void;
}

export function BoardEditor({ board, data, readOnly, onTakeOver, setBeforeRelease }: BoardEditorProps) {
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

  useCanvasViewport();
  usePenInput(api, penInputOptions, hoverOverlayRef);
  useHandleLibrary({ excalidrawAPI: api, adapter: LIBRARY_ADAPTER });
  const commands = useMemo(() => (api ? createEditorCommands(api) : null), [api]);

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
      onFreedrawWarning: (count) => showFreedrawNotice(apiRef.current, count),
    });
    controllerRef.current = controller;
    setBeforeRelease(() => controller.dispose());

    const flushFinal = () => void controller.flush({ final: true });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushFinal();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flushFinal);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flushFinal);
      if (controllerRef.current === controller) controllerRef.current = null;
      setBeforeRelease(async () => {});
      void controller.dispose();
    };
  }, [board.id, data, readOnly, setBeforeRelease]);

  // Los tableros que ya son pesados avisan una sola vez al abrirse.
  useEffect(() => {
    if (api && !readOnly && data.baseline.freedrawCount >= FREEDRAW_WARN_THRESHOLD) {
      showFreedrawNotice(api, data.baseline.freedrawCount);
    }
  }, [api, data, readOnly]);

  // Cmd/Ctrl+S: el tablero se guarda solo; guarda de inmediato en lugar de la exportación de Excalidraw.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();
      void controllerRef.current?.flush().then(() => api?.setToast({ message: "Guardado", duration: 1500 }));
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [api]);

  useEffect(() => {
    document.title = `${board.title} · ${APP_NAME}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [board.title]);

  const handleChange = useCallback(
    (elements: readonly OrderedExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      controllerRef.current?.handleChange(elements, appState, files);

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
    [readOnly],
  );

  const goHome = useCallback(() => navigate("/"), [navigate]);

  const renderTopRightUI = useCallback(
    (isMobile: boolean) => (
      <EditorTopBar
        title={board.title}
        status={readOnly ? "readonly" : status}
        compact={isMobile}
        onRename={readOnly ? undefined : () => setRenameOpen(true)}
      />
    ),
    [board.title, readOnly, status],
  );

  return (
    <div className="relative h-full w-full" data-testid="board-editor">
      <Excalidraw
        excalidrawAPI={(instance) => {
          apiRef.current = instance;
          setApi(instance);
        }}
        initialData={data.initialData}
        onChange={handleChange}
        name={board.title}
        langCode="es-ES"
        theme={theme}
        viewModeEnabled={readOnly}
        UIOptions={UI_OPTIONS}
        renderTopRightUI={renderTopRightUI}
        autoFocus
        handleKeyboardGlobally
        aiEnabled={false}
      >
        <MainMenu>
          <MainMenu.Item icon={<ArrowLeft size={16} strokeWidth={1.75} />} onSelect={goHome}>
            Tableros
          </MainMenu.Item>
          {readOnly ? null : (
            <MainMenu.Item icon={<Pencil size={16} strokeWidth={1.75} />} onSelect={() => setRenameOpen(true)}>
              Renombrar…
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
              {penMode ? "Desactivar modo lápiz" : "Activar modo lápiz"}
            </MainMenu.Item>
          )}
          {readOnly ? null : (
            <MainMenu.Item
              icon={<SlidersHorizontal size={16} strokeWidth={1.75} />}
              onSelect={() => setPenSettingsOpen(true)}
            >
              Ajustes del lápiz…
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
              <span className="font-display text-heading text-accent-bright">{APP_NAME}</span>
            </WelcomeScreen.Center.Logo>
            <WelcomeScreen.Center.Heading>Elige una herramienta y empieza a dibujar.</WelcomeScreen.Center.Heading>
            <WelcomeScreen.Center.Menu>
              <WelcomeScreen.Center.MenuItemHelp />
            </WelcomeScreen.Center.Menu>
          </WelcomeScreen.Center>
        </WelcomeScreen>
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
            className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-lg border border-border-strong bg-bg-elevated px-4 py-2 shadow-md"
          >
            <span className="text-body-sm text-fg-default">
              Este tablero está abierto en otra pestaña. Aquí solo puedes verlo.
            </span>
            <Button size="sm" onClick={onTakeOver}>
              Editar aquí
            </Button>
          </div>
        </div>
      ) : null}

      <RenameBoardDialog boardId={board.id} title={board.title} open={renameOpen} onOpenChange={setRenameOpen} />
      <PenSettingsDialog open={penSettingsOpen} onOpenChange={setPenSettingsOpen} />
    </div>
  );
}
