import { Gauge, MoreHorizontal, Star } from "lucide-react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LabelChip } from "@/components/ui/label-chip";
import { preloadEditor } from "@/features/dashboard/board-files";
import { BoardMenuItems } from "@/features/dashboard/BoardMenu";
import { useThumbnail } from "@/features/dashboard/use-dashboard-data";
import { useLocale, useT } from "@/i18n";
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
  const t = useT();
  const locale = useLocale();
  const dark = useTheme((state) => state.resolved === "dark");
  const thumbnail = useThumbnail(board.id, dark);
  const inTrash = board.deletedAt !== null;
  const favorite = board.favoritedAt !== null;
  const boardTags = tags.filter((tag) => board.tagIds.includes(tag.id));
  const heavy = board.freedrawCount >= FREEDRAW_WARN_THRESHOLD;

  const body = (
    <>
      <div className={cn("relative aspect-[4/3] overflow-hidden rounded-media", !thumbnail && "bg-surface-2")}>
        {/* Sin miniatura (tablero vacío o aún sin generar) queda la superficie lisa: un ícono de
            "imagen rota" sugeriría un error que no existe. */}
        {thumbnail ? (
          <>
            {/* El color de canvas propio del tablero (dato del usuario) rellena alrededor de la
                imagen; en oscuro, con el mismo filtro con el que Excalidraw pinta el lienzo. */}
            <div
              aria-hidden
              className={cn("absolute inset-0", dark && "excalidraw-dark-filter")}
              style={{ backgroundColor: thumbnail.background }}
            />
            <img src={thumbnail.url} alt="" draggable={false} className="relative size-full object-contain" />
          </>
        ) : null}
      </div>
      <div className="grid gap-1 px-1 pt-3">
        <h2 className="truncate font-display text-heading text-fg-default">{board.title}</h2>
        <p className="truncate font-mono text-label text-fg-subtle">
          {inTrash
            ? t.board.trashed(formatRelative(board.deletedAt!, locale))
            : t.board.edited(formatRelative(board.updatedAt, locale))}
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
            "group relative flex flex-col overflow-hidden rounded-2xl border border-border-default bg-surface-1 p-3",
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
              className="flex flex-col rounded-media outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright"
            >
              {body}
            </Link>
          )}

          <div className="flex min-h-7 flex-wrap items-center gap-1.5 px-1 pt-2">
            {boardTags.map((tag) => (
              <LabelChip key={tag.id} color={tag.color} name={tag.name} />
            ))}
            {heavy ? (
              <span
                className="inline-flex items-center gap-1 font-mono text-label text-warning"
                title={t.board.heavyDetail(board.freedrawCount)}
              >
                <Gauge size={14} strokeWidth={1.75} aria-hidden />
                {t.board.heavy}
                {/* `title` solo aparece con puntero: el detalle también llega a los lectores de pantalla. */}
                <span className="sr-only">: {t.board.heavyDetail(board.freedrawCount)}</span>
              </span>
            ) : null}
          </div>

          <div className="absolute top-5 right-5 flex gap-2">
            {inTrash ? null : (
              <Button
                variant="ghost"
                size="icon-sm"
                // Nombre fijo + estado en aria-pressed: un nombre que cambia con el estado confunde al lector.
                aria-pressed={favorite}
                aria-label={t.board.favorite(board.title)}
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
                  aria-label={t.board.actions(board.title)}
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
