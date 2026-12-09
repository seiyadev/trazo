import { RECENT_LIMIT } from "@/lib/constants";
import type { Board, Folder } from "@/lib/db/types";
import { matchesQuery } from "@/lib/search";

export const DASHBOARD_VIEWS = ["all", "recent", "favorites", "trash"] as const;
export type DashboardView = (typeof DASHBOARD_VIEWS)[number];

export const SORT_KEYS = ["updated", "name", "created"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABELS: Record<SortKey, string> = {
  updated: "Última edición",
  name: "Nombre",
  created: "Fecha de creación",
};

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

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

function sortBoards(boards: Board[], sort: SortKey): Board[] {
  const sorted = [...boards];
  if (sort === "name") sorted.sort((a, b) => collator.compare(a.title, b.title));
  else if (sort === "created") sorted.sort((a, b) => b.createdAt - a.createdAt);
  else sorted.sort((a, b) => b.updatedAt - a.updatedAt);
  return sorted;
}

/** Filtrado en memoria (escala personal: cientos de tableros). */
export function filterBoards(boards: readonly Board[], filter: BoardFilter): Board[] {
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
  return sortBoards(result, filter.sort);
}

export function viewTitle(filter: BoardFilter, folders: readonly Folder[]): string {
  if (filter.view === "trash") return "Papelera";
  if (filter.view === "recent") return "Recientes";
  if (filter.view === "favorites") return "Favoritos";
  if (filter.folderId === NO_FOLDER) return "Sin carpeta";
  if (filter.folderId) return folders.find((folder) => folder.id === filter.folderId)?.name ?? "Carpeta";
  return "Todos los tableros";
}
