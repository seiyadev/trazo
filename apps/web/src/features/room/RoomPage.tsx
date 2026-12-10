import { roomTokenFromFragment } from "@trazo/shared";
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { RailRow } from "@/features/editor/RailRow";
import { useExcalidrawLayoutRefresh } from "@/features/editor/use-excalidraw-layout-refresh";
import { useRailLayout } from "@/features/editor/use-rail-layout";
import { RoomTopBar } from "@/features/room/RoomTopBar";
import { type LiveRoomState, useLiveRoom } from "@/features/room/use-live-room";
import { saveSceneCopy } from "@/features/share/save-copy";
import { errorMessage, EXCALIDRAW_LANG, restoreDocumentLanguage, useLocale, useT } from "@/i18n";
import { cn } from "@/lib/cn";
import { APP_NAME } from "@/lib/constants";
import { AppError, type AppErrorCode } from "@/lib/errors";
import { buildRemoteInitialData, Excalidraw, MainMenu, nonDeletedElements } from "@/lib/excalidraw/adapter";
import type { AppState, ExcalidrawImperativeAPI, ExcalidrawInitialDataState, ExcalidrawProps } from "@/lib/excalidraw/types";
import { guestIdentity } from "@/lib/room/identity";
import type { RoomEnd, Snapshot } from "@/lib/room/room-session";
import { useTheme } from "@/lib/theme";

const CANVAS_ACTIONS = {
  // Un invitado no vacía el tablero de otro de un clic; sí puede exportar lo que ve.
  canvasActions: { loadScene: false, saveToActiveFile: false, clearCanvas: false, export: { saveFileToDisk: true }, toggleTheme: true },
} satisfies ExcalidrawProps["UIOptions"];
// Objetos fijos: Excalidraw compara `tools` por referencia para volver a pintar la barra.
const UI_OPTIONS: ExcalidrawProps["UIOptions"] = { ...CANVAS_ACTIONS, tools: { image: true } };
/** Sin permiso del dueño: sin herramienta de imagen (y Excalidraw ya no pega ni suelta imágenes). */
const UI_OPTIONS_WITHOUT_IMAGES: ExcalidrawProps["UIOptions"] = { ...CANVAS_ACTIONS, tools: { image: false } };

/** Ruta `/r/:roomId#k=<token>`: dibujar en el tablero de otra persona, en vivo, sin guardar nada local. */
export function RoomPage() {
  const { roomId = "" } = useParams();
  const t = useT();
  const token = useMemo(() => roomTokenFromFragment(window.location.hash), []);
  const access = useMemo(() => (token ? { id: roomId, token } : null), [roomId, token]);
  // Nombre y color al azar por visita: el invitado no tiene cuenta y la sala no guarda quién entró.
  const [identity] = useState(() => guestIdentity(t.room.names));
  const [initial, setInitial] = useState<ExcalidrawInitialDataState | null>(null);
  const [title, setTitle] = useState("");
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);

  const onSnapshot = useCallback((snapshot: Snapshot) => {
    setTitle(snapshot.title);
    setInitial((current) => current ?? buildRemoteInitialData(snapshot.elements, snapshot.appState, useTheme.getState().resolved));
  }, []);
  const onImageRejected = useCallback(
    (code: AppErrorCode) =>
      toast({ title: t.room.guest.imageNotShared, description: errorMessage(new AppError(code), t), variant: "warning" }),
    [t],
  );
  const room = useLiveRoom({ access, identity, api, onSnapshot, onImageRejected });

  if (!token) return <RoomUnavailable message={t.room.guest.missingToken} />;
  if (!initial && room.state.phase === "ended") return <RoomUnavailable message={endMessage(room.state.end, t)} />;
  if (!initial) return <RoomLoading />;
  return (
    <RoomCanvas
      title={title}
      initialData={initial}
      state={room.state}
      onApi={setApi}
      api={api}
      onSceneChange={room.onSceneChange}
      onPointerUpdate={room.onPointerUpdate}
      onFollow={room.follow}
    />
  );
}

/**
 * A quién se sigue y dónde está la vista, como atributos del contenedor (para las pruebas). Se
 * escriben directo en el DOM: un estado de React volvería a pintar Excalidraw en cada paneo.
 */
function exposeView(target: HTMLElement | null, appState: AppState): void {
  if (!target) return;
  target.dataset.following = appState.userToFollow?.socketId ?? "";
  target.dataset.scroll = `${Math.round(appState.scrollX)},${Math.round(appState.scrollY)}`;
}

function endMessage(end: RoomEnd | null, t: ReturnType<typeof useT>): string {
  return errorMessage(new AppError(end === "full" ? "room/full" : "room/not-found"), t);
}

function RoomLoading() {
  const t = useT();
  return (
    <main className="grid h-full place-content-center gap-3 text-center" aria-busy="true">
      <Loader2 className="mx-auto text-fg-subtle motion-safe:animate-spin" size={20} strokeWidth={1.75} aria-hidden />
      <p role="status" className="font-mono text-mono text-fg-muted">
        {t.room.guest.loading}
      </p>
    </main>
  );
}

function RoomUnavailable({ message }: { message: string }) {
  const t = useT();

  useEffect(() => {
    document.title = t.common.pageTitle(t.room.guest.unavailable);
  }, [t]);

  return (
    <main className="grid h-full place-content-center gap-4 p-6 text-center" data-testid="room-unavailable">
      <h1 className="font-display text-heading-lg">{t.room.guest.unavailable}</h1>
      <p className="text-body text-fg-muted">{message}</p>
      <div className="flex justify-center">
        <Button asChild variant="outline">
          <Link to="/">{t.common.backToBoards}</Link>
        </Button>
      </div>
    </main>
  );
}

interface RoomCanvasProps {
  title: string;
  initialData: ExcalidrawInitialDataState;
  state: LiveRoomState;
  api: ExcalidrawImperativeAPI | null;
  onApi: (api: ExcalidrawImperativeAPI) => void;
  onSceneChange: ReturnType<typeof useLiveRoom>["onSceneChange"];
  onPointerUpdate: ReturnType<typeof useLiveRoom>["onPointerUpdate"];
  onFollow: ReturnType<typeof useLiveRoom>["follow"];
}

function RoomCanvas({ title, initialData, state, api, onApi, onSceneChange, onPointerUpdate, onFollow }: RoomCanvasProps) {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const theme = useTheme((current) => current.resolved);
  const setThemeMode = useTheme((current) => current.setMode);
  const [elementCount, setElementCount] = useState(() => initialData.elements?.length ?? 0);
  const mainRef = useRef<HTMLElement>(null);
  useExcalidrawLayoutRefresh(api, mainRef);
  const ended = state.phase === "ended";

  useEffect(() => restoreDocumentLanguage, []);
  useEffect(() => {
    document.title = t.common.pageTitle(title);
    return () => {
      document.title = APP_NAME;
    };
  }, [title, t]);

  const goHome = useCallback(() => navigate("/"), [navigate]);

  const saveCopy = useCallback(async () => {
    if (!api) return;
    try {
      const copy = await saveSceneCopy(api, t.board.copyOf(title));
      toast({ title: t.room.guest.copySaved, variant: "success" });
      navigate(`/b/${copy.id}`);
    } catch (error) {
      toast({ title: t.room.guest.copyFailed, description: errorMessage(error, t), variant: "error" });
    }
  }, [api, navigate, t, title]);

  const rail = useRailLayout(true);
  const topBar = useMemo(
    () => (
      <RoomTopBar
        title={title}
        state={state}
        layout={rail}
        onBack={goHome}
        onSaveCopy={() => void saveCopy()}
        onFollow={onFollow}
      />
    ),
    [title, state, rail, goHome, saveCopy, onFollow],
  );
  // Junto a las herramientas solo si cabe; si no, va en su fila (RailRow), como en el editor.
  const renderTopRightUI = useCallback(() => (rail.placement === "toolbar" ? topBar : null), [rail.placement, topBar]);

  return (
    <main
      ref={mainRef}
      className="relative h-full w-full"
      data-testid="room-page"
      data-rail={rail.placement}
      data-rail-labels={rail.labels}
      data-phase={state.phase}
      data-element-count={elementCount}
    >
      <h1 className="sr-only">{title}</h1>
      <Excalidraw
        excalidrawAPI={onApi}
        initialData={initialData}
        langCode={EXCALIDRAW_LANG[locale]}
        theme={theme}
        viewModeEnabled={ended}
        isCollaborating={!ended}
        UIOptions={state.imagesAllowed ? UI_OPTIONS : UI_OPTIONS_WITHOUT_IMAGES}
        renderTopRightUI={renderTopRightUI}
        name={title}
        autoFocus
        aiEnabled={false}
        onPointerUpdate={ended ? undefined : onPointerUpdate}
        onChange={(elements, appState, files) => {
          if (!ended) onSceneChange(elements, appState, files);
          setElementCount(nonDeletedElements(elements).length);
          exposeView(mainRef.current, appState);
          // Tema cambiado dentro de Excalidraw: pasa a ser el tema de la app.
          if (appState.theme !== useTheme.getState().resolved) setThemeMode(appState.theme);
        }}
      >
        <MainMenu>
          <MainMenu.Item onSelect={goHome}>{t.common.boards}</MainMenu.Item>
          <MainMenu.Item onSelect={() => void saveCopy()}>{t.room.guest.saveCopy}</MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
        {rail.placement === "row" ? <RailRow>{topBar}</RailRow> : null}
      </Excalidraw>

      {ended ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 z-(--z-sticky) flex justify-center px-4",
            // Con la barra en su fila, el aviso va debajo de ella.
            rail.placement === "row" ? "top-28" : "top-16",
          )}
        >
          <div
            role="status"
            data-testid="room-ended"
            className="pointer-events-auto grid max-w-md gap-2 rounded-2xl border border-border-strong bg-bg-elevated px-4 py-3 shadow-md"
          >
            <p className="text-body-sm font-medium text-fg-default">{t.room.guest.closedTitle}</p>
            <p className="text-body-sm text-fg-muted">{t.room.guest.closedDetail}</p>
            <div>
              <Button size="sm" onClick={() => void saveCopy()}>
                {t.room.guest.saveCopy}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
