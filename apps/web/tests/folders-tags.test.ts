import { beforeEach, describe, expect, it } from "vitest";

import { createBoard, moveBoardToFolder, toggleBoardTag } from "@/lib/db/boards";
import { createFolder, deleteFolder, moveFolder, renameFolder } from "@/lib/db/folders";
import { db } from "@/lib/db/schema";
import { createTag, deleteTag, updateTag } from "@/lib/db/tags";

import { resetDb } from "./helpers";

beforeEach(resetDb);

describe("folders", () => {
  it("creates in order, renames, reorders", async () => {
    const a = await createFolder("Trabajo");
    const b = await createFolder("Personal");
    expect(await createFolder("   ")).toBeNull();
    await renameFolder(a!.id, "Clientes");
    await moveFolder(b!.id, -1);
    const names = (await db.folders.orderBy("order").toArray()).map((f) => f.name);
    expect(names).toEqual(["Personal", "Clientes"]);
  });

  it("deleting a folder keeps its boards", async () => {
    const folder = await createFolder("Temporal");
    const board = await createBoard();
    await moveBoardToFolder(board.id, folder!.id);
    await deleteFolder(folder!.id);
    expect((await db.boards.get(board.id))?.folderId).toBeNull();
  });
});

describe("tags", () => {
  it("updates and deletes everywhere", async () => {
    const tag = await createTag("Idea", "purple");
    const other = await createTag("Urgente", "#ff0000");
    const board = await createBoard();
    await toggleBoardTag(board.id, tag!.id);
    await toggleBoardTag(board.id, other!.id);
    await updateTag(tag!.id, { name: "Ideas", color: "blue" });
    expect(await db.tags.get(tag!.id)).toMatchObject({ name: "Ideas", color: "blue" });
    await deleteTag(tag!.id);
    expect((await db.boards.get(board.id))?.tagIds).toEqual([other!.id]);
  });
});
