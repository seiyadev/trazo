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
import { Link, useSearchParams } from "react-router";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LabelChip } from "@/components/ui/label-chip";
import { NO_FOLDER, parseFilter, type DashboardView } from "@/features/dashboard/board-query";
import { openDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { cn } from "@/lib/cn";
import { APP_NAME } from "@/lib/constants";
import { moveFolder } from "@/lib/db/folders";
import type { Board, Folder, Tag } from "@/lib/db/types";

interface SidebarProps {
  boards: readonly Board[];
  folders: readonly Folder[];
  tags: readonly Tag[];
  /** Cierra el sheet móvil después de navegar. */
  onNavigate?: () => void;
}

const itemClass = (active: boolean) =>
  cn(
    "relative flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 text-body-sm transition-colors duration-(--dur-fast)",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-bright",
    "pointer-coarse:h-11",
    active
      ? "bg-accent-bg text-accent-strong [&_svg]:text-accent-strong"
      : "text-fg-muted hover:bg-surface-3 hover:text-fg-default [&_svg]:text-fg-subtle",
  );

function Count({ value }: { value: number }) {
  return value ? <span className="ml-auto font-mono text-mono-sm text-fg-subtle">{value}</span> : null;
}

export function Sidebar({ boards, folders, tags, onNavigate }: SidebarProps) {
  const [params] = useSearchParams();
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

  const tagHref = (tagId: string) => {
    const next = new URLSearchParams(params);
    const selected = new Set(filter.tagIds);
    if (selected.has(tagId)) selected.delete(tagId);
    else selected.add(tagId);
    if (selected.size) next.set("tags", [...selected].join(","));
    else next.delete("tags");
    if (next.get("view") === "trash") next.delete("view");
    const search = next.toString();
    return search ? `/?${search}` : "/";
  };

  const isView = (view: DashboardView) => filter.view === view && !filter.folderId;

  return (
    <nav aria-label="Tableros" className="flex h-full flex-col gap-5 overflow-y-auto p-3 scrollbar-thin">
      <Link to="/" onClick={onNavigate} className="flex items-center gap-2 px-2.5 pt-1">
        <img src="/favicon.svg" alt="" className="size-6" />
        <span className="font-display text-wordmark text-fg-default">{APP_NAME}</span>
      </Link>

      <ul className="grid gap-0.5">
        <li className="flex">
          <Link to={href({})} onClick={onNavigate} className={itemClass(isView("all"))} aria-current={isView("all") ? "page" : undefined}>
            <LayoutGrid size={16} strokeWidth={1.75} aria-hidden />
            Todos
            <Count value={live.length} />
          </Link>
        </li>
        <li className="flex">
          <Link to={href({ view: "recent" })} onClick={onNavigate} className={itemClass(isView("recent"))} aria-current={isView("recent") ? "page" : undefined}>
            <Clock size={16} strokeWidth={1.75} aria-hidden />
            Recientes
          </Link>
        </li>
        <li className="flex">
          <Link to={href({ view: "favorites" })} onClick={onNavigate} className={itemClass(isView("favorites"))} aria-current={isView("favorites") ? "page" : undefined}>
            <Star size={16} strokeWidth={1.75} aria-hidden />
            Favoritos
            <Count value={live.filter((board) => board.favoritedAt !== null).length} />
          </Link>
        </li>
      </ul>

      <section aria-labelledby="sidebar-folders" className="grid gap-1">
        <header className="flex items-center justify-between pl-2.5">
          <h2 id="sidebar-folders" className="font-mono text-mono-sm text-fg-subtle uppercase">
            Carpetas
          </h2>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Nueva carpeta"
            onClick={() => openDashboardDialog({ kind: "folder" })}
          >
            <FolderPlus size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </header>
        <ul className="grid gap-0.5">
          {folders.map((folder, index) => {
            const active = filter.folderId === folder.id && filter.view === "all";
            return (
              <li key={folder.id} className="group flex items-center gap-1">
                <Link
                  to={href({ folder: folder.id })}
                  onClick={onNavigate}
                  className={itemClass(active)}
                  aria-current={active ? "page" : undefined}
                >
                  <FolderClosed size={16} strokeWidth={1.75} aria-hidden />
                  <span className="truncate">{folder.name}</span>
                  <Count value={live.filter((board) => board.folderId === folder.id).length} />
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Opciones de la carpeta “${folder.name}”`}>
                      <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => openDashboardDialog({ kind: "folder", folder })}>
                      <Pencil size={16} strokeWidth={1.75} />
                      Renombrar…
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === 0} onSelect={() => void moveFolder(folder.id, -1)}>
                      <ChevronUp size={16} strokeWidth={1.75} />
                      Subir
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={index === folders.length - 1}
                      onSelect={() => void moveFolder(folder.id, 1)}
                    >
                      <ChevronDown size={16} strokeWidth={1.75} />
                      Bajar
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="danger" onSelect={() => openDashboardDialog({ kind: "delete-folder", folder })}>
                      <Trash2 size={16} strokeWidth={1.75} />
                      Eliminar carpeta…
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
                <FolderClosed size={16} strokeWidth={1.75} className="opacity-60" aria-hidden />
                Sin carpeta
                <Count value={live.filter((board) => board.folderId === null).length} />
              </Link>
            </li>
          ) : (
            <li className="px-2.5 text-body-sm text-fg-subtle">Agrupa tus tableros por proyecto.</li>
          )}
        </ul>
      </section>

      <section aria-labelledby="sidebar-tags" className="grid gap-1">
        <header className="flex items-center justify-between pl-2.5">
          <h2 id="sidebar-tags" className="font-mono text-mono-sm text-fg-subtle uppercase">
            Etiquetas
          </h2>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Nueva etiqueta"
            onClick={() => openDashboardDialog({ kind: "tag" })}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </header>
        <ul className="grid gap-0.5">
          {tags.map((tag) => {
            const selected = filter.tagIds.includes(tag.id);
            return (
              <li key={tag.id} className="flex items-center gap-1">
                <Link
                  to={tagHref(tag.id)}
                  onClick={onNavigate}
                  className={itemClass(selected)}
                  aria-pressed={selected}
                  aria-label={`Filtrar por ${tag.name}`}
                >
                  <LabelChip color={tag.color} size="bar" className="w-3.5" />
                  <span className="truncate">{tag.name}</span>
                  <Count value={live.filter((board) => board.tagIds.includes(tag.id)).length} />
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Opciones de la etiqueta “${tag.name}”`}>
                      <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => openDashboardDialog({ kind: "tag", tag })}>
                      <Pencil size={16} strokeWidth={1.75} />
                      Editar…
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="danger" onSelect={() => openDashboardDialog({ kind: "delete-tag", tag })}>
                      <Trash2 size={16} strokeWidth={1.75} />
                      Eliminar etiqueta…
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
          {tags.length ? null : <li className="px-2.5 text-body-sm text-fg-subtle">Marca tableros por tema.</li>}
        </ul>
      </section>

      <div className="mt-auto grid gap-0.5 border-t border-border-default pt-3">
        <Link
          to={href({ view: "trash" })}
          onClick={onNavigate}
          className={itemClass(filter.view === "trash")}
          aria-current={filter.view === "trash" ? "page" : undefined}
        >
          <Trash2 size={16} strokeWidth={1.75} aria-hidden />
          Papelera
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
          <Settings size={16} strokeWidth={1.75} aria-hidden />
          Ajustes
        </button>
      </div>
    </nav>
  );
}
