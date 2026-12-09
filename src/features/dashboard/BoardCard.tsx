import { Gauge, ImageOff, MoreHorizontal, Star } from "lucide-react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LabelChip } from "@/components/ui/label-chip";
import { preloadEditor } from "@/features/dashboard/board-files";
import { BoardMenuItems } from "@/features/dashboard/BoardMenu";
import { useThumbnail } from "@/features/dashboard/use-dashboard-data";
import { cn } from "@/lib/cn";
import { FREEDRAW_WARN_THRESHOLD } from "@/lib/constants";
import { setFavorite } from "@/lib/db/boards";
import type { Board, Folder, Tag } from "@/lib/db/types";
import { formatRelative } from "@/lib/format";
import { useTheme } from "@/lib/theme";

interface BoardCardProps {
  board: Board;
  folders: readonly Folder[];
  tags: readonly Tag[];
}

export function BoardCard({ board, folders, tags }: BoardCardProps) {
  const thumbnail = useThumbnail(board.id);
  const dark = useTheme((state) => state.resolved === "dark");
  const inTrash = board.deletedAt !== null;
  const favorite = board.favoritedAt !== null;
  const boardTags = tags.filter((tag) => board.tagIds.includes(tag.id));
  const heavy = board.freedrawCount >= FREEDRAW_WARN_THRESHOLD;

  const body = (
    <>
      <div
        className={cn(
          "relative aspect-[4/3] overflow-hidden",
          thumbnail ? (dark ? "excalidraw-dark-filter" : undefined) : "bg-surface-2",
        )}
        // El color de canvas propio del tablero (dato del usuario) rellena alrededor de la imagen.
        style={thumbnail ? { backgroundColor: thumbnail.background } : undefined}
      >
        {thumbnail ? (
          <img src={thumbnail.url} alt="" draggable={false} className="size-full object-contain" />
        ) : (
          <div className="grid size-full place-items-center text-fg-faint">
            <ImageOff size={20} strokeWidth={1.75} aria-hidden />
          </div>
        )}
      </div>
      <div className="grid gap-0.5 px-3 pt-2.5">
        <h2 className="truncate font-display text-heading-sm text-fg-default">{board.title}</h2>
        <p className="truncate font-mono text-mono-sm text-fg-subtle">
          {inTrash ? `En la papelera ${formatRelative(board.deletedAt!)}` : `Editado ${formatRelative(board.updatedAt)}`}
        </p>
      </div>
    </>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <article
          data-testid="board-card"
          data-board-id={board.id}
          className={cn(
            "group relative flex flex-col overflow-hidden rounded-lg border border-border-default bg-surface-1",
            "transition-[border-color,box-shadow] duration-(--dur-fast) ease-out hover:border-border-strong hover:shadow-sm",
            "focus-within:border-border-strong",
          )}
        >
          {inTrash ? (
            <div className="flex flex-col">{body}</div>
          ) : (
            <Link
              to={`/b/${board.id}`}
              onPointerEnter={preloadEditor}
              onFocus={preloadEditor}
              className="flex flex-col rounded-lg outline-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-bright"
            >
              {body}
            </Link>
          )}

          <div className="flex min-h-9 flex-wrap items-center gap-1.5 px-3 pt-1.5 pb-3">
            {boardTags.map((tag) => (
              <LabelChip key={tag.id} color={tag.color} name={tag.name} />
            ))}
            {heavy ? (
              <span
                className="inline-flex items-center gap-1 font-mono text-mono-sm text-warning"
                title={`${board.freedrawCount} trazos a mano: Excalidraw puede ir lento`}
              >
                <Gauge size={14} strokeWidth={1.75} aria-hidden />
                Muchos trazos
              </span>
            ) : null}
          </div>

          <div className="absolute top-2 right-2 flex gap-1">
            {inTrash ? null : (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-pressed={favorite}
                aria-label={favorite ? `Quitar “${board.title}” de favoritos` : `Añadir “${board.title}” a favoritos`}
                className="bg-bg-elevated/90 shadow-sm"
                onClick={() => void setFavorite(board.id, !favorite)}
              >
                <Star
                  size={16}
                  strokeWidth={1.75}
                  className={favorite ? "fill-warning text-warning" : undefined}
                  aria-hidden
                />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Acciones de “${board.title}”`}
                  className="bg-bg-elevated/90 shadow-sm"
                >
                  <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <BoardMenuItems kind="dropdown" board={board} folders={folders} tags={tags} />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </article>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <BoardMenuItems kind="context" board={board} folders={folders} tags={tags} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
