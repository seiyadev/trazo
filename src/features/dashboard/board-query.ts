import type { Locale, Messages } from "@/i18n";
import { RECENT_LIMIT } from "@/lib/constants";
import type { Board, Folder, Tag } from "@/lib/db/types";
import { compareText } from "@/lib/format";
import { matchesQuery } from "@/lib/search";

export const DASHBOARD_VIEWS = ["all", "recent", "favorites", "trash"] as const;
export type DashboardView = (typeof DASHBOARD_VIEWS)[number];

export const SORT_KEYS = ["updated", "name", "created"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/** `folder=none` lista los tableros sin carpeta. */
export const NO_FOLDER = "none";

export interface BoardFilter {
  view: DashboardView;
  folderId: string | null;
  tagIds: string[];
  query: string;
  sort: SortKey;
}

export function parseFilter(params: URLSearchParams): BoardFilter {
  const view = params.get("view");
  const sort = params.get("sort");
  return {
    view: (DASHBOARD_VIEWS as readonly string[]).includes(view ?? "") ? (view as DashboardView) : "all",
    folderId: params.get("folder") || null,
    tagIds: (params.get("tags") ?? "").split(",").filter(Boolean),
    query: params.get("q") ?? "",
    sort: (SORT_KEYS as readonly string[]).includes(sort ?? "") ? (sort as SortKey) : "updated",
  };
}

export function isFiltered(filter: BoardFilter): boolean {
  return Boolean(filter.query.trim()) || filter.tagIds.length > 0;
}

function sortBoards(boards: Board[], sort: SortKey, locale: Locale): Board[] {
  const sorted = [...boards];
  if (sort === "name") sorted.sort((a, b) => compareText(a.title, b.title, locale));
  else if (sort === "created") sorted.sort((a, b) => b.createdAt - a.createdAt);
  else sorted.sort((a, b) => b.updatedAt - a.updatedAt);
  return sorted;
}

/** Filtrado en memoria (escala personal: cientos de tableros). */
export function filterBoards(boards: readonly Board[], filter: BoardFilter, locale: Locale): Board[] {
  let result = boards.filter((board) => (filter.view === "trash" ? board.deletedAt !== null : board.deletedAt === null));

  if (filter.view === "favorites") result = result.filter((board) => board.favoritedAt !== null);
  if (filter.view === "recent") result = result.filter((board) => board.openedAt > 0);
  if (filter.folderId && filter.view !== "trash") {
    result = result.filter((board) =>
      filter.folderId === NO_FOLDER ? board.folderId === null : board.folderId === filter.folderId,
    );
  }
  if (filter.tagIds.length > 0) {
    result = result.filter((board) => filter.tagIds.every((tagId) => board.tagIds.includes(tagId)));
  }
  if (filter.query.trim()) result = result.filter((board) => matchesQuery(board.searchText, filter.query));

  if (filter.view === "trash") return result.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  if (filter.view === "recent") return result.sort((a, b) => b.openedAt - a.openedAt).slice(0, RECENT_LIMIT);
  return sortBoards(result, filter.sort, locale);
}

export function viewTitle(filter: BoardFilter, folders: readonly Folder[], t: Messages): string {
  const { views } = t.dashboard;
  if (filter.view === "trash") return views.trash;
  if (filter.view === "recent") return views.recent;
  if (filter.view === "favorites") return views.favorites;
  if (filter.folderId === NO_FOLDER) return views.noFolder;
  const folder = filter.folderId ? folders.find((item) => item.id === filter.folderId) : undefined;
  return folder?.name ?? views.allBoards;
}

/**
 * Un enlace viejo puede apuntar a una carpeta o etiqueta borrada: la carpeta mostraría una vista
 * vacía con título genérico y la etiqueta filtraría todo sin motivo visible. Devuelve los parámetros
 * sin esos ids, o `null` si no hay nada que limpiar.
 */
export function withoutStaleIds(
  params: URLSearchParams,
  folders: readonly Folder[],
  tags: readonly Tag[],
): URLSearchParams | null {
  const filter = parseFilter(params);
  const next = new URLSearchParams(params);
  let changed = false;

  if (filter.folderId && filter.folderId !== NO_FOLDER && !folders.some((folder) => folder.id === filter.folderId)) {
    next.delete("folder");
    changed = true;
  }
  const knownTags = filter.tagIds.filter((tagId) => tags.some((tag) => tag.id === tagId));
  if (knownTags.length !== filter.tagIds.length) {
    if (knownTags.length) next.set("tags", knownTags.join(","));
    else next.delete("tags");
    changed = true;
  }
  return changed ? next : null;
}
