import { Upload } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { BackupReminder } from "@/features/dashboard/BackupReminder";
import { BoardCard } from "@/features/dashboard/BoardCard";
import { IMPORT_ACCEPT } from "@/features/dashboard/board-files";
import { filterBoards, NO_FOLDER, parseFilter, viewTitle } from "@/features/dashboard/board-query";
import { DashboardDialogs } from "@/features/dashboard/dashboard-dialogs";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { EmptyState } from "@/features/dashboard/EmptyState";
import { importWithToasts } from "@/features/dashboard/import-actions";
import { Sidebar } from "@/features/dashboard/Sidebar";
import { useBoards, useFolders, useLastBackupAt, useTags } from "@/features/dashboard/use-dashboard-data";
import { useFileDrop } from "@/features/dashboard/use-file-drop";
import { useThumbnailRepair } from "@/features/dashboard/use-thumbnail-repair";
import { needsBackupReminder } from "@/lib/backup/backup";
import { createBoard } from "@/lib/db/boards";
import { requestPersistentStorage } from "@/lib/storage";

export function DashboardPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const filter = parseFilter(params);
  const boards = useBoards();
  const folders = useFolders();
  const tags = useTags();
  const lastBackupAt = useLastBackupAt();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  useThumbnailRepair(boards);

  const targetFolder = filter.folderId && filter.folderId !== NO_FOLDER ? filter.folderId : null;
  const visible = useMemo(() => (boards ? filterBoards(boards, filter) : []), [boards, filter]);
  const trashCount = boards?.filter((board) => board.deletedAt !== null).length ?? 0;
  const hasBoards = (boards?.length ?? 0) - trashCount > 0;

  const create = useCallback(async () => {
    const isFirst = !hasBoards;
    const board = await createBoard({ folderId: targetFolder });
    // Los datos solo viven en este navegador: pedirle que no los desaloje (sin aviso en Chrome/Safari).
    if (isFirst) void requestPersistentStorage();
    navigate(`/b/${board.id}`);
  }, [hasBoards, navigate, targetFolder]);

  const onDropFiles = useCallback((files: File[]) => void importWithToasts(files, targetFolder), [targetFolder]);
  const dragging = useFileDrop(onDropFiles);

  const sidebar = <Sidebar boards={boards ?? []} folders={folders} tags={tags} />;

  return (
    <div className="flex h-full">
      <aside className="hidden w-60 shrink-0 border-r border-border-default bg-bg-sunken md:block">{sidebar}</aside>
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="p-0">
          <VisuallyHidden>
            <SheetTitle>Menú</SheetTitle>
          </VisuallyHidden>
          <Sidebar boards={boards ?? []} folders={folders} tags={tags} onNavigate={() => setSidebarOpen(false)} />
        </SheetContent>
      </Sheet>

      <main className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader
          title={viewTitle(filter, folders)}
          trashCount={trashCount}
          onOpenSidebar={() => setSidebarOpen(true)}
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
            void importWithToasts(files, targetFolder);
          }}
        />

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
          {boards && lastBackupAt !== undefined && needsBackupReminder(boards, lastBackupAt) ? (
            <BackupReminder />
          ) : null}
          {boards === undefined ? null : visible.length === 0 ? (
            <EmptyState filter={filter} hasBoards={hasBoards} onCreate={() => void create()} />
          ) : (
            <ul
              aria-label="Tableros"
              className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-4 p-4 md:p-6"
            >
              {visible.map((board) => (
                <li key={board.id}>
                  <BoardCard board={board} folders={folders} tags={tags} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>

      {dragging ? (
        <div className="pointer-events-none fixed inset-0 z-(--z-overlay) grid place-items-center bg-bg-default/80 backdrop-blur-sm">
          <div className="grid place-items-center gap-3 rounded-xl border-2 border-dashed border-accent-bright px-10 py-8 text-center">
            <Upload className="text-accent-bright" size={24} strokeWidth={1.75} aria-hidden />
            <p className="font-display text-heading-sm text-fg-default">Suelta para importar</p>
            <p className="text-body-sm text-fg-muted">.excalidraw, PNG/SVG con escena, .excalidrawlib o backup .zip</p>
          </div>
        </div>
      ) : null}

      <DashboardDialogs />
    </div>
  );
}
