import { type SharedBoard, tokenFromFragment } from "@trazo/shared";
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { missingImageIds, toBinaryFile } from "@/features/share/remote-files";
import { SharedTopBar } from "@/features/share/SharedTopBar";
import { useSharedBoardPolling } from "@/features/share/use-shared-board";
import { errorMessage, EXCALIDRAW_LANG, restoreDocumentLanguage, useLocale, useT } from "@/i18n";
import { fetchSharedBoard, fetchSharedFile } from "@/lib/api/shares";
import { APP_NAME } from "@/lib/constants";
import { createBoardFromScene } from "@/lib/db/boards";
import { AppError } from "@/lib/errors";
import {
  buildRemoteInitialData,
  CaptureUpdateAction,
  Excalidraw,
  MainMenu,
  restoreRemoteElements,
  sceneHash,
} from "@/lib/excalidraw/adapter";
import { pickPersistedAppState, toFileRecords } from "@/lib/excalidraw/scene-utils";
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@/lib/excalidraw/types";
import { collectFileIds } from "@/lib/search";
import { useTheme } from "@/lib/theme";

type ViewerState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; board: SharedBoard; etag: string | null };

const UI_OPTIONS: ExcalidrawProps["UIOptions"] = {
  canvasActions: { loadScene: false, saveToActiveFile: false, clearCanvas: false, export: { saveFileToDisk: true }, toggleTheme: true },
};

/** Ruta `/s/:shareId#t=<token>`: tablero de otra persona, solo lectura y sin guardar nada local. */
export function ShareViewerPage() {
  const { shareId = "" } = useParams();
  const token = useMemo(() => tokenFromFragment(window.location.hash), []);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ViewerState>(() =>
    token ? { status: "loading" } : { status: "error", error: new AppError("share/not-found") },
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetchSharedBoard(shareId, token, null).then(
      (result) => active && result.changed && setState({ status: "ready", board: result.board, etag: result.etag }),
      (error: unknown) => active && setState({ status: "error", error }),
    );
    return () => {
      active = false;
    };
  }, [shareId, token, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((value) => value + 1);
  }, []);
  const onGone = useCallback((error: AppError) => setState({ status: "error", error }), []);

  if (state.status === "loading") return <ViewerLoading />;
  if (state.status === "error") return <ViewerUnavailable error={state.error} missingToken={!token} onRetry={retry} />;
  return <SharedBoardView shareId={shareId} token={token!} initial={state.board} initialEtag={state.etag} onGone={onGone} />;
}

function ViewerLoading() {
  const t = useT();
  return (
    <main className="grid h-full place-content-center gap-3 text-center" aria-busy="true">
      <Loader2 className="mx-auto text-fg-subtle motion-safe:animate-spin" size={20} strokeWidth={1.75} aria-hidden />
      <p role="status" className="font-mono text-mono text-fg-muted">
        {t.share.viewer.loading}
      </p>
    </main>
  );
}

function ViewerUnavailable({ error, missingToken, onRetry }: { error: unknown; missingToken: boolean; onRetry: () => void }) {
  const t = useT();
  const gone = error instanceof AppError && error.code === "share/not-found";

  useEffect(() => {
    document.title = t.common.pageTitle(t.share.viewer.unavailable);
  }, [t]);

  return (
    <main className="grid h-full place-content-center gap-4 p-6 text-center" data-testid="share-unavailable">
      <h1 className="font-display text-heading-lg">{t.share.viewer.unavailable}</h1>
      <p className="text-body text-fg-muted">{missingToken ? t.share.viewer.missingToken : errorMessage(error, t)}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {gone ? null : <Button onClick={onRetry}>{t.common.retry}</Button>}
        <Button asChild variant="outline">
          <Link to="/">{t.common.backToBoards}</Link>
        </Button>
      </div>
    </main>
  );
}

interface SharedBoardViewProps {
  shareId: string;
  token: string;
  initial: SharedBoard;
  initialEtag: string | null;
  onGone: (error: AppError) => void;
}

function SharedBoardView({ shareId, token, initial, initialEtag, onGone }: SharedBoardViewProps) {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const theme = useTheme((state) => state.resolved);
  const setThemeMode = useTheme((state) => state.setMode);
  const [title, setTitle] = useState(initial.title);
  const [elementCount, setElementCount] = useState(initial.elements.length);
  const [fileCount, setFileCount] = useState(0);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const loadedFiles = useRef(new Set<string>());
  // Solo la escena inicial: los cambios posteriores llegan con updateScene.
  const [initialData] = useState(() => buildRemoteInitialData(initial.elements, initial.appState, useTheme.getState().resolved));

  const loadFiles = useCallback(
    async (target: ExcalidrawImperativeAPI, elements: readonly unknown[]) => {
      for (const id of missingImageIds(elements, loadedFiles.current)) {
        loadedFiles.current.add(id);
        try {
          target.addFiles([await toBinaryFile(id, await fetchSharedFile(shareId, token, id))]);
          setFileCount(loadedFiles.current.size);
        } catch {
          // Una imagen que no carga se reintenta con el siguiente cambio del tablero.
          loadedFiles.current.delete(id);
        }
      }
    },
    [shareId, token],
  );

  useEffect(() => {
    if (api) void loadFiles(api, initial.elements);
  }, [api, initial, loadFiles]);

  useSharedBoardPolling(shareId, token, initialEtag, {
    onGone,
    onChange: (board) => {
      if (!api) return;
      const elements = restoreRemoteElements(board.elements);
      const background = board.appState.viewBackgroundColor;
      api.updateScene({
        elements,
        appState: typeof background === "string" ? { viewBackgroundColor: background } : undefined,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      setTitle(board.title);
      setElementCount(elements.length);
      void loadFiles(api, board.elements);
    },
  });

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
      const elements = api.getSceneElements();
      const copy = await createBoardFromScene({
        title: t.board.copyOf(title),
        elements,
        appState: pickPersistedAppState(api.getAppState()),
        files: await toFileRecords(api.getFiles(), collectFileIds(elements)),
        sceneHash: sceneHash(elements),
      });
      toast({ title: t.share.viewer.copySaved, variant: "success" });
      navigate(`/b/${copy.id}`);
    } catch (error) {
      toast({ title: t.share.viewer.copyFailed, description: errorMessage(error, t), variant: "error" });
    }
  }, [api, navigate, t, title]);

  const renderTopRightUI = useCallback(
    (isMobile: boolean) => (
      <SharedTopBar title={title} compact={isMobile} onBack={goHome} onSaveCopy={() => void saveCopy()} />
    ),
    [title, goHome, saveCopy],
  );

  return (
    <main className="relative h-full w-full" data-testid="share-viewer" data-element-count={elementCount} data-file-count={fileCount}>
      <h1 className="sr-only">{title}</h1>
      <Excalidraw
        excalidrawAPI={setApi}
        initialData={initialData}
        langCode={EXCALIDRAW_LANG[locale]}
        theme={theme}
        viewModeEnabled
        UIOptions={UI_OPTIONS}
        renderTopRightUI={renderTopRightUI}
        name={title}
        autoFocus
        aiEnabled={false}
        onChange={(_elements, appState) => {
          // Tema cambiado dentro de Excalidraw: pasa a ser el tema de la app.
          if (appState.theme !== useTheme.getState().resolved) setThemeMode(appState.theme);
        }}
      >
        <MainMenu>
          <MainMenu.Item onSelect={goHome}>{t.common.boards}</MainMenu.Item>
          <MainMenu.Item onSelect={() => void saveCopy()}>{t.share.viewer.saveCopy}</MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
      </Excalidraw>
    </main>
  );
}
