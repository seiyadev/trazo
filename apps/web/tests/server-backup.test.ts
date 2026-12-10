import { BOARD_FIELDS, buildServerBackup, encodeStamp, type SyncBoard } from "@trazo/shared";
import { beforeEach, describe, expect, it } from "vitest";

import { restoreBackup } from "@/lib/backup/backup";
import { loadLibraryItems } from "@/lib/db/meta";
import { db } from "@/lib/db/schema";

import { resetDb } from "./helpers";

const stamp = encodeStamp(5000, 0, "server");
const clocks = Object.fromEntries(BOARD_FIELDS.map((field) => [field, stamp])) as SyncBoard["clocks"];

function board(id: string, overrides: Partial<SyncBoard> = {}): SyncBoard {
  return {
    id,
    title: `Tablero ${id}`,
    folderId: "f1",
    tagIds: ["t1"],
    favoritedAt: null,
    trashedAt: null,
    createdAt: 1000,
    contentUpdatedAt: 4000,
    appState: { viewBackgroundColor: "#ffc9c9" },
    clocks,
    ...overrides,
  };
}

const element = (id: string, index: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: "rectangle",
  version: 3,
  versionNonce: 11,
  isDeleted: false,
  index,
  x: 0,
  y: 0,
  ...extra,
});

describe("server backups", () => {
  beforeEach(resetDb);

  it("restore on a fresh device through the regular restore", async () => {
    const bytes = new TextEncoder().encode("png-bytes");
    const { zip, boardCount } = buildServerBackup({
      exportedAt: Date.UTC(2026, 11, 13),
      origin: "https://trazo.seiyadev.com",
      boards: [board("b1"), board("b2", { trashedAt: 3000 })],
      elements: new Map([
        [
          "b1",
          [
            element("e2", "a1"),
            element("e1", "a0"),
            element("gone", "a2", { isDeleted: true }),
            element("img", "a3", { type: "image", fileId: "file-1" }),
          ],
        ],
      ]),
      folders: [
        { id: "f1", name: "Clientes", position: 2, createdAt: 1, clocks: { name: stamp, position: stamp }, deleted: false },
        { id: "f2", name: "Borrada", position: 3, createdAt: 1, clocks: { name: stamp, position: stamp }, deleted: true },
      ],
      tags: [{ id: "t1", name: "Idea", color: "purple", createdAt: 1, clocks: { name: stamp, color: stamp }, deleted: false }],
      library: [
        { id: "l1", data: { id: "l1", status: "unpublished", elements: [], created: 1 }, createdAt: 1, deleted: false },
        { id: "l2", data: { id: "l2" }, createdAt: 1, deleted: true },
      ],
      files: new Map([["file-1", { mimeType: "image/png", data: bytes, createdAt: 1 }]]),
    });
    expect(boardCount).toBe(2);

    expect(await restoreBackup(new Blob([zip as Uint8Array<ArrayBuffer>]))).toEqual({ added: 2, updated: 0, skipped: 0 });
    expect(await db.boards.get("b1")).toMatchObject({ title: "Tablero b1", folderId: "f1", tagIds: ["t1"], updatedAt: 4000, clocks });
    expect(await db.boards.get("b2")).toMatchObject({ deletedAt: 3000 });
    const scene = await db.scenes.get("b1");
    expect(scene?.elements.map((e) => e.id)).toEqual(["e1", "e2", "img"]);
    expect(scene?.appState.viewBackgroundColor).toBe("#ffc9c9");
    expect(new TextDecoder().decode((await db.files.get("file-1"))!.data)).toBe("png-bytes");
    expect((await db.folders.toArray()).map((folder) => [folder.id, folder.order])).toEqual([["f1", 2]]);
    expect((await db.tags.toArray()).map((tag) => tag.name)).toEqual(["Idea"]);
    expect((await loadLibraryItems()).map((item) => item.id)).toEqual(["l1"]);
  });
});
