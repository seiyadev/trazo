import {
  ChevronDown,
  ChevronUp,
  Clock,
  FolderClosed,
  FolderPlus,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings,
  Star,
  Trash2,
} from "lucide-react";
import { useId } from "react";
import { Link, useSearchParams } from "react-router";

import { Isologo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LabelChip } from "@/components/ui/label-chip";
import { AccountRow } from "@/features/account/AccountRow";
import { NO_FOLDER, parseFilter, type DashboardView } from "@/features/dashboard/board-query";
import { openDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { useT } from "@/i18n";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/cn";
import { moveFolder } from "@/lib/db/folders";
import type { Board, Folder, Tag } from "@/lib/db/types";

interface SidebarProps {
  boards: readonly Board[];
  folders: readonly Folder[];
  tags: readonly Tag[];
  /** Cierra el sheet móvil después de navegar. */
  onNavigate?: () => void;
}

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

const itemClass = (active: boolean) =>
  cn(
    "relative flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-control px-3 text-left text-body-sm transition-colors duration-(--dur-fast)",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-bright",
    "pointer-coarse:h-11",
    active
      ? // El peso y el anillo marcan el ítem activo sin depender del color (WCAG 1.4.1).
        "bg-accent-bg font-medium text-accent-strong shadow-[inset_0_0_0_1px_var(--color-accent-border)] [&_svg]:text-accent-strong"
      : "text-fg-muted hover:bg-surface-3 hover:text-fg-default [&_svg]:text-fg-subtle",
  );

function Count({ value }: { value: number }) {
  const t = useT();
  if (!value) return null;
  // El número solo es ambiguo para un lector de pantalla ("Favoritos 3"): se lee "3 tableros".
  return (
    <span className="ml-auto font-mono text-label">
      <span aria-hidden>{value}</span>
      <span className="sr-only">, {t.board.count(value)}</span>
    </span>
  );
}

export function Sidebar({ boards, folders, tags, onNavigate }: SidebarProps) {
  const t = useT();
  const [params, setParams] = useSearchParams();
  // El sidebar se monta dos veces (columna de escritorio y sheet móvil): ids únicos por instancia.
  const foldersHeading = useId();
  const tagsHeading = useId();
  const filter = parseFilter(params);
  const live = boards.filter((board) => board.deletedAt === null);
  const trashed = boards.length - live.length;

  /** Las vistas y carpetas reinician los filtros de etiquetas; la búsqueda se conserva. */
  const href = (patch: { view?: DashboardView; folder?: string }) => {
    const next = new URLSearchParams();
    if (patch.view && patch.view !== "all") next.set("view", patch.view);
    if (patch.folder) next.set("folder", patch.folder);
    if (filter.query) next.set("q", filter.query);
    if (filter.sort !== "updated") next.set("sort", filter.sort);
    const search = next.toString();
    return search ? `/?${search}` : "/";
  };

  /** Alternar una etiqueta es un filtro, no una navegación: el sheet móvil sigue abierto para elegir varias. */
  const toggleTag = (tagId: string) => {
    const next = new URLSearchParams(params);
    const selected = new Set(filter.tagIds);
    if (selected.has(tagId)) selected.delete(tagId);
    else selected.add(tagId);
    if (selected.size) next.set("tags", [...selected].join(","));
    else next.delete("tags");
    if (next.get("view") === "trash") next.delete("view");
    setParams(next);
  };

  const isView = (view: DashboardView) => filter.view === view && !filter.folderId;
  const viewLink = (view: DashboardView, icon: React.ReactNode, label: string, count?: number) => (
    <li className="flex">
      <Link
        to={href({ view })}
        onClick={onNavigate}
        className={itemClass(isView(view))}
        aria-current={isView(view) ? "page" : undefined}
      >
        {icon}
        {label}
        {count === undefined ? null : <Count value={count} />}
      </Link>
    </li>
  );

  return (
    <nav aria-label={t.dashboard.navigation} className="flex h-full flex-col gap-5 overflow-y-auto p-3 scrollbar-thin">
      <Link
        to="/"
        onClick={onNavigate}
        aria-label={APP_NAME}
        className="flex min-h-11 w-fit items-center rounded-control px-3 focus-visible:outline-2 focus-visible:outline-accent-bright"
      >
        <Isologo decorative />
      </Link>

      <ul className="grid gap-0.5">
        {viewLink("all", <LayoutGrid {...ICON} />, t.dashboard.views.all, live.length)}
        {viewLink("recent", <Clock {...ICON} />, t.dashboard.views.recent)}
        {viewLink(
          "favorites",
          <Star {...ICON} />,
          t.dashboard.views.favorites,
          live.filter((board) => board.favoritedAt !== null).length,
        )}
      </ul>

      <section aria-labelledby={foldersHeading} className="grid gap-1">
        <header className="flex items-center justify-between pl-3">
          <h2 id={foldersHeading} className="font-mono text-label text-fg-subtle uppercase">
            {t.sidebar.folders}
          </h2>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t.sidebar.newFolder}
            onClick={() => openDashboardDialog({ kind: "folder" })}
          >
            <FolderPlus {...ICON} />
          </Button>
        </header>
        <ul className="grid gap-0.5">
          {folders.map((folder, index) => {
            const active = filter.folderId === folder.id && filter.view === "all";
            return (
              <li key={folder.id} className="flex items-center gap-1">
                <Link
                  to={href({ folder: folder.id })}
                  onClick={onNavigate}
                  className={itemClass(active)}
                  aria-current={active ? "page" : undefined}
                >
                  <FolderClosed {...ICON} />
                  <span className="truncate">{folder.name}</span>
                  <Count value={live.filter((board) => board.folderId === folder.id).length} />
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={t.sidebar.folderOptions(folder.name)}>
                      <MoreHorizontal {...ICON} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => openDashboardDialog({ kind: "folder", folder })}>
                      <Pencil {...ICON} />
                      {t.sidebar.rename}
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === 0} onSelect={() => void moveFolder(folder.id, -1)}>
                      <ChevronUp {...ICON} />
                      {t.sidebar.moveUp}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={index === folders.length - 1}
                      onSelect={() => void moveFolder(folder.id, 1)}
                    >
                      <ChevronDown {...ICON} />
                      {t.sidebar.moveDown}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="danger"
                      onSelect={() => openDashboardDialog({ kind: "delete-folder", folder })}
                    >
                      <Trash2 {...ICON} />
                      {t.sidebar.deleteFolder}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
          {folders.length ? (
            <li className="flex">
              <Link
                to={href({ folder: NO_FOLDER })}
                onClick={onNavigate}
                className={itemClass(filter.folderId === NO_FOLDER)}
                aria-current={filter.folderId === NO_FOLDER ? "page" : undefined}
              >
                <FolderClosed {...ICON} className="opacity-60" />
                {t.dashboard.views.noFolder}
                <Count value={live.filter((board) => board.folderId === null).length} />
              </Link>
            </li>
          ) : (
            <li className="px-3 text-body-sm text-fg-muted">{t.sidebar.foldersHint}</li>
          )}
        </ul>
      </section>

      <section aria-labelledby={tagsHeading} className="grid gap-1">
        <header className="flex items-center justify-between pl-3">
          <h2 id={tagsHeading} className="font-mono text-label text-fg-subtle uppercase">
            {t.sidebar.tags}
          </h2>
          <Button variant="ghost" size="icon-sm" aria-label={t.sidebar.newTag} onClick={() => openDashboardDialog({ kind: "tag" })}>
            <Plus {...ICON} />
          </Button>
        </header>
        <ul className="grid gap-0.5">
          {tags.map((tag) => {
            const selected = filter.tagIds.includes(tag.id);
            return (
              <li key={tag.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleTag(tag.id)}
                  className={itemClass(selected)}
                  aria-pressed={selected}
                >
                  <LabelChip color={tag.color} size="bar" decorative className="w-3.5 shrink-0" />
                  <span className="truncate">{tag.name}</span>
                  <Count value={live.filter((board) => board.tagIds.includes(tag.id)).length} />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={t.sidebar.tagOptions(tag.name)}>
                      <MoreHorizontal {...ICON} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => openDashboardDialog({ kind: "tag", tag })}>
                      <Pencil {...ICON} />
                      {t.sidebar.edit}
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="danger" onSelect={() => openDashboardDialog({ kind: "delete-tag", tag })}>
                      <Trash2 {...ICON} />
                      {t.sidebar.deleteTag}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
          {tags.length ? null : <li className="px-3 text-body-sm text-fg-muted">{t.sidebar.tagsHint}</li>}
        </ul>
      </section>

      <div className="mt-auto grid gap-0.5 border-t border-border-default pt-3">
        <Link
          to={href({ view: "trash" })}
          onClick={onNavigate}
          className={itemClass(filter.view === "trash")}
          aria-current={filter.view === "trash" ? "page" : undefined}
        >
          <Trash2 {...ICON} />
          {t.dashboard.views.trash}
          <Count value={trashed} />
        </Link>
        <button
          type="button"
          className={itemClass(false)}
          onClick={() => {
            onNavigate?.();
            openDashboardDialog({ kind: "settings" });
          }}
        >
          <Settings {...ICON} />
          {t.sidebar.settings}
        </button>
        <AccountRow
          className={itemClass(false)}
          onOpen={() => {
            onNavigate?.();
            openDashboardDialog({ kind: "settings" });
          }}
        />
      </div>
    </nav>
  );
}
