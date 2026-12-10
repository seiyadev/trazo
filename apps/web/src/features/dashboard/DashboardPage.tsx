import { Upload } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

import { forgetOpenedBoard, openedBoard, rememberDashboardUrl } from "@/app/return-store";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { SkipLink } from "@/components/ui/skip-link";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { BackupReminder } from "@/features/dashboard/BackupReminder";
import { BoardCard } from "@/features/dashboard/BoardCard";
import { IMPORT_ACCEPT, isBackupFile } from "@/features/dashboard/board-files";
import { filterBoards, NO_FOLDER, parseFilter, viewTitle, withoutStaleIds } from "@/features/dashboard/board-query";
import { openDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { DashboardDialogs } from "@/features/dashboard/dashboard-dialogs";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { EmptyState } from "@/features/dashboard/EmptyState";
import { importWithToasts } from "@/features/dashboard/import-actions";
import { Sidebar } from "@/features/dashboard/Sidebar";
import { useBoards, useFolders, useLastBackupAt, useTags } from "@/features/dashboard/use-dashboard-data";
import { useFileDrop } from "@/features/dashboard/use-file-drop";
import { focusBoardCard, useGridFocus } from "@/features/dashboard/use-grid-focus";
import { useThumbnailRepair } from "@/features/dashboard/use-thumbnail-repair";
import { useLocale, useT } from "@/i18n";
import { needsBackupReminder } from "@/lib/backup/backup";
import { APP_NAME } from "@/lib/constants";
import { createBoard } from "@/lib/db/boards";
import type { Folder, FolderId, Tag } from "@/lib/db/types";
import { requestPersistentStorage } from "@/lib/storage";

const SKELETON_CARDS = 6;
const EMPTY_FOLDERS: Folder[] = [];
const EMPTY_TAGS: Tag[] = [];

/** Un enlace viejo a una carpeta o etiqueta borrada (o borrar la carpeta que se está viendo) limpia la URL. */
function useStaleFilterCleanup(folders: readonly Folder[] | undefined, tags: readonly Tag[] | undefined) {
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!folders || !tags) return;
    const cleaned = withoutStaleIds(params, folders, tags);
    if (cleaned) setParams(cleaned, { replace: true });
  }, [folders, tags, params, setParams]);
}

/**
 * Al volver del editor, el foco regresa a la tarjeta del tablero que se abrió (WCAG 2.4.3); se guarda
 * además la URL actual para que "Tableros" en el editor vuelva a esta misma vista.
 */
function useReturnFocus(list: React.RefObject<HTMLElement | null>, ready: boolean) {
  const location = useLocation();
  // Se lee en el primer render y se olvida al montar (lectura idempotente: StrictMode renderiza dos veces).
  const [returningTo] = useState(openedBoard);
  const handled = useRef(false);

  useEffect(() => forgetOpenedBoard(), []);

  useEffect(() => {
    rememberDashboardUrl(`${location.pathname}${location.search}`);
  }, [location.pathname, location.search]);

  useLayoutEffect(() => {
    if (!ready || !returningTo || handled.current) return;
    handled.current = true;
    focusBoardCard(list.current, returningTo);
  }, [ready, returningTo, list]);
}

function BoardGridSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="p-4 md:p-6">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-4">
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <div key={index} className="grid gap-3 rounded-2xl border border-border-default bg-surface-1 p-3">
            <div className="aspect-[4/3] rounded-media bg-surface-2 motion-safe:animate-pulse" />
            <div className="h-4 w-2/3 rounded-full bg-surface-2 motion-safe:animate-pulse" />
            <div className="h-3 w-1/3 rounded-full bg-surface-2 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const filter = useMemo(() => parseFilter(params), [params]);
  const boards = useBoards();
  const folders = useFolders();
  const tags = useTags();
  const lastBackupAt = useLastBackupAt();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const creating = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useThumbnailRepair(boards);
  useStaleFilterCleanup(folders, tags);

  const targetFolder = filter.folderId && filter.folderId !== NO_FOLDER ? filter.folderId : null;
  const visible = useMemo(() => (boards ? filterBoards(boards, filter, locale) : []), [boards, filter, locale]);
  const visibleIds = useMemo(() => visible.map((board) => board.id), [visible]);
  const trashCount = boards?.filter((board) => board.deletedAt !== null).length ?? 0;
  const hasBoards = (boards?.length ?? 0) - trashCount > 0;
  const title = viewTitle(filter, folders ?? EMPTY_FOLDERS, t);
  const onGridFocus = useGridFocus(listRef, visibleIds, titleRef);
  useReturnFocus(listRef, visible.length > 0);

  useEffect(() => {
    const isHome = filter.view === "all" && !filter.folderId;
    document.title = isHome ? APP_NAME : t.common.pageTitle(title);
  }, [filter.view, filter.folderId, title, t]);

  const create = useCallback(async () => {
    // Un doble toque no debe crear dos tableros.
    if (creating.current) return;
    creating.current = true;
    try {
      const isFirst = !hasBoards;
      const board = await createBoard({ folderId: targetFolder });
      // Los datos solo viven en este navegador: pedirle que no los desaloje (sin aviso en Chrome/Safari).
      if (isFirst) void requestPersistentStorage();
      navigate(`/b/${board.id}`);
    } finally {
      creating.current = false;
    }
  }, [hasBoards, navigate, targetFolder]);

  const runImport = useCallback((files: File[], folderId: FolderId | null) => {
    setImporting(true);
    void importWithToasts(files, folderId).finally(() => setImporting(false));
  }, []);

  /** Un respaldo se combina con los tableros existentes: se confirma antes, sobre todo si llegó soltado por error. */
  const importFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      if (files.some(isBackupFile)) openDashboardDialog({ kind: "restore-backup", files, folderId: targetFolder });
      else runImport(files, targetFolder);
    },
    [runImport, targetFolder],
  );
  const dragging = useFileDrop(importFiles);

  return (
    <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
      <div className="flex h-full">
        <SkipLink
          href="#boards"
          onClick={(event) => {
            event.preventDefault();
            mainRef.current?.focus();
          }}
        >
          {t.dashboard.skipToBoards}
        </SkipLink>
        <aside
          aria-label={t.dashboard.sidebar}
          className="hidden w-60 shrink-0 border-r border-border-default bg-bg-sunken md:block"
        >
          <Sidebar boards={boards ?? []} folders={folders ?? EMPTY_FOLDERS} tags={tags ?? EMPTY_TAGS} />
        </aside>
        <SheetContent side="left" className="p-0">
          <VisuallyHidden>
            <SheetTitle>{t.dashboard.menu}</SheetTitle>
            <SheetDescription>{t.dashboard.menuDescription}</SheetDescription>
          </VisuallyHidden>
          <Sidebar
            boards={boards ?? []}
            folders={folders ?? EMPTY_FOLDERS}
            tags={tags ?? EMPTY_TAGS}
            onNavigate={() => setSidebarOpen(false)}
          />
        </SheetContent>

        <main id="boards" ref={mainRef} tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-hidden">
          <DashboardHeader
            title={title}
            titleRef={titleRef}
            trashCount={trashCount}
            resultCount={boards ? visible.length : null}
            importing={importing}
            onCreate={() => void create()}
            onImport={() => fileInput.current?.click()}
          />
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={IMPORT_ACCEPT}
            className="hidden"
            data-testid="import-input"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              importFiles(files);
            }}
          />

          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            {boards && lastBackupAt !== undefined && needsBackupReminder(boards, lastBackupAt) ? (
              <BackupReminder />
            ) : null}
            {boards === undefined ? (
              <BoardGridSkeleton label={t.dashboard.loading} />
            ) : visible.length === 0 ? (
              <EmptyState filter={filter} hasBoards={hasBoards} onCreate={() => void create()} />
            ) : (
              <ul
                ref={listRef}
                aria-label={t.dashboard.boardList}
                onFocus={onGridFocus}
                className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-4 p-4 md:p-6"
              >
                {visible.map((board) => (
                  <li key={board.id}>
                    <BoardCard board={board} folders={folders ?? EMPTY_FOLDERS} tags={tags ?? EMPTY_TAGS} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </main>

        {dragging ? (
          <div className="pointer-events-none fixed inset-0 z-(--z-overlay) grid place-items-center bg-bg-default/80 backdrop-blur-sm">
            <div className="grid place-items-center gap-3 rounded-card border-2 border-dashed border-accent-bright px-10 py-8 text-center">
              <Upload className="text-accent-bright" size={24} strokeWidth={1.75} aria-hidden />
              <p className="font-display text-heading text-fg-default">{t.dashboard.drop.title}</p>
              <p className="text-body-sm text-fg-muted">{t.dashboard.drop.formats}</p>
            </div>
          </div>
        ) : null}

        <DashboardDialogs />
      </div>
    </Sheet>
  );
}
