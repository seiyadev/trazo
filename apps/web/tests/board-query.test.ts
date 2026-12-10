import { describe, expect, it } from "vitest";

import { filterBoards, NO_FOLDER, parseFilter, type BoardFilter } from "@/features/dashboard/board-query";
import { isThumbnailStale } from "@/features/dashboard/use-thumbnail-repair";
import type { Board } from "@/lib/db/types";

const board = (partial: Partial<Board> & { id: string }): Board => ({
  title: partial.id,
  folderId: null,
  tagIds: [],
  favoritedAt: null,
  createdAt: 0,
  updatedAt: 0,
  openedAt: 0,
  deletedAt: null,
  searchText: partial.id,
  sceneHash: 0,
  thumbnailHash: null,
  freedrawCount: 0,
  clocks: {} as Board["clocks"],
  ...partial,
});

const base: BoardFilter = { view: "all", folderId: null, tagIds: [], query: "", sort: "updated" };
const ids = (boards: Board[]) => boards.map((b) => b.id);

const boards = [
  board({ id: "a", title: "Zeta", updatedAt: 3, createdAt: 1, folderId: "f1", tagIds: ["x", "y"], searchText: "zeta flujo" }),
  board({ id: "b", title: "alfa", updatedAt: 1, createdAt: 3, favoritedAt: 5, openedAt: 10, tagIds: ["x"] }),
  board({ id: "c", title: "Beta 10", updatedAt: 2, createdAt: 2, openedAt: 20 }),
  board({ id: "d", title: "Beta 9", deletedAt: 100 }),
];

describe("board query", () => {
  it("parses the URL with safe defaults", () => {
    expect(parseFilter(new URLSearchParams("view=nope&sort=bad"))).toEqual(base);
    expect(parseFilter(new URLSearchParams("view=trash&folder=f1&tags=x,y&q=hola&sort=name"))).toEqual({
      view: "trash",
      folderId: "f1",
      tagIds: ["x", "y"],
      query: "hola",
      sort: "name",
    });
  });

  it("lists non-deleted boards by last edit", () => {
    expect(ids(filterBoards(boards, base, "es-MX"))).toEqual(["a", "c", "b"]);
  });

  it("sorts by name (natural, case-insensitive) and by creation", () => {
    expect(ids(filterBoards(boards, { ...base, sort: "name" }, "es-MX"))).toEqual(["b", "c", "a"]);
    expect(ids(filterBoards(boards, { ...base, sort: "created" }, "es-MX"))).toEqual(["b", "c", "a"]);
  });

  it("filters views", () => {
    expect(ids(filterBoards(boards, { ...base, view: "favorites" }, "es-MX"))).toEqual(["b"]);
    expect(ids(filterBoards(boards, { ...base, view: "recent" }, "es-MX"))).toEqual(["c", "b"]);
    expect(ids(filterBoards(boards, { ...base, view: "trash" }, "es-MX"))).toEqual(["d"]);
  });

  it("filters by folder, no folder, tags (all must match) and query", () => {
    expect(ids(filterBoards(boards, { ...base, folderId: "f1" }, "es-MX"))).toEqual(["a"]);
    expect(ids(filterBoards(boards, { ...base, folderId: NO_FOLDER }, "es-MX"))).toEqual(["c", "b"]);
    expect(ids(filterBoards(boards, { ...base, tagIds: ["x"] }, "es-MX"))).toEqual(["a", "b"]);
    expect(ids(filterBoards(boards, { ...base, tagIds: ["x", "y"] }, "es-MX"))).toEqual(["a"]);
    expect(ids(filterBoards(boards, { ...base, query: "FLUJO" }, "es-MX"))).toEqual(["a"]);
  });
});

describe("thumbnail staleness", () => {
  it("is stale when the thumbnail doesn't match the saved scene", () => {
    expect(isThumbnailStale(board({ id: "new", sceneHash: 0 }))).toBe(false);
    expect(isThumbnailStale(board({ id: "fresh", sceneHash: 7, thumbnailHash: 7 }))).toBe(false);
    expect(isThumbnailStale(board({ id: "old", sceneHash: 8, thumbnailHash: 7 }))).toBe(true);
    expect(isThumbnailStale(board({ id: "none", sceneHash: 8 }))).toBe(true);
    expect(isThumbnailStale(board({ id: "trash", sceneHash: 8, deletedAt: 1 }))).toBe(false);
  });
});
