import { beforeEach, describe, expect, it, vi } from "vitest";

import { createBoard } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import { SaveController, type SaveStatus } from "@/lib/excalidraw/save-controller";
import type { AppState, BinaryFiles, ExcalidrawElement } from "@/lib/excalidraw/types";

import { decodeBytes, el, fakeHash, freedrawEl, imageEl, resetDb, thumbnailImages } from "./helpers";

beforeEach(resetDb);

const appState = (patch: Partial<AppState> = {}) =>
  ({
    scrollX: 0,
    scrollY: 0,
    zoom: { value: 1 },
    viewBackgroundColor: "#ffffff",
    gridSize: 20,
    gridStep: 5,
    gridModeEnabled: false,
    ...patch,
  }) as AppState;

const PNG = "data:image/png;base64,iVBORw0KGgo=";

async function setup(overrides: { freedrawCount?: number } = {}) {
  const board = await createBoard();
  const statuses: SaveStatus[] = [];
  const renderThumbnail = vi.fn(async () => thumbnailImages());
  const onFreedrawWarning = vi.fn();
  const controller = new SaveController({
    boardId: board.id,
    hash: fakeHash,
    nonDeleted: (elements) => elements.filter((e) => !e.isDeleted),
    renderThumbnail,
    initial: {
      sceneHash: fakeHash([]),
      appState: { viewBackgroundColor: "#ffffff", gridSize: 20, gridStep: 5, gridModeEnabled: false },
      viewport: null,
      freedrawCount: overrides.freedrawCount ?? 0,
      thumbnailHash: null,
    },
    onStatus: (status) => statuses.push(status),
    onFreedrawWarning,
    debounceMs: 5,
    thumbnailDelayMs: 5,
  });
  return { board, controller, statuses, renderThumbnail, onFreedrawWarning };
}

describe("SaveController", () => {
  it("does not save when only the viewport changes, then stores it on flush", async () => {
    const { board, controller, statuses } = await setup();
    controller.handleChange([], appState({ scrollX: 50 }), {});
    await controller.flush();
    expect(statuses).toEqual([]);
    expect((await db.scenes.get(board.id))?.viewport).toEqual({ scrollX: 50, scrollY: 0, zoom: 1 });
  });

  it("debounces changes and saves the latest snapshot", async () => {
    const { board, controller, statuses } = await setup();
    const first = el({ type: "rectangle" });
    controller.handleChange([first], appState(), {});
    controller.handleChange([first, el({ type: "ellipse" })], appState(), {});
    await controller.flush();
    expect((await db.scenes.get(board.id))?.elements).toHaveLength(2);
    expect(statuses).toContain("saving");
    expect(controller.getStatus()).toBe("saved");
  });

  it("saves deleted elements as removed", async () => {
    const { board, controller } = await setup();
    const rect = el({ type: "rectangle" });
    controller.handleChange([rect], appState(), {});
    await controller.flush();
    const deleted = { ...rect, isDeleted: true, version: 2 } as ExcalidrawElement;
    controller.handleChange([deleted], appState(), {});
    await controller.flush();
    expect((await db.scenes.get(board.id))?.elements).toEqual([]);
  });

  it("reaches 'saved' when viewport-only changes arrive while a save is pending", async () => {
    const { controller } = await setup();
    controller.handleChange([el({ type: "rectangle" })], appState(), {});
    const pendingElements = [el({ type: "ellipse" })];
    controller.handleChange(pendingElements, appState(), {});
    controller.handleChange(pendingElements, appState({ scrollX: 10 }), {});
    controller.handleChange(pendingElements, appState({ scrollX: 20 }), {});
    await controller.flush();
    expect(controller.getStatus()).toBe("saved");
  });

  it("persists appState changes (background, grid)", async () => {
    const { board, controller } = await setup();
    controller.handleChange([], appState({ viewBackgroundColor: "#ffc9c9" }), {});
    await controller.flush();
    expect((await db.scenes.get(board.id))?.appState.viewBackgroundColor).toBe("#ffc9c9");
  });

  it("stores image files from Excalidraw's dataURLs as Blobs", async () => {
    const { controller } = await setup();
    const files = {
      img: { id: "img", mimeType: "image/png", dataURL: PNG, created: 1 },
    } as unknown as BinaryFiles;
    controller.handleChange([imageEl("img")], appState(), files);
    await controller.flush();
    const stored = await db.files.get("img");
    expect(stored?.data).toBeInstanceOf(ArrayBuffer);
    expect(stored?.mimeType).toBe("image/png");
  });

  it("renders the thumbnail on the final flush", async () => {
    const { board, controller, renderThumbnail } = await setup();
    controller.handleChange([el({ type: "rectangle" })], appState(), {});
    await controller.flush({ final: true });
    expect(renderThumbnail).toHaveBeenCalledTimes(1);
    const thumbnail = await db.thumbnails.get(board.id);
    expect(decodeBytes(thumbnail?.data)).toBe("light-png");
    expect(decodeBytes(thumbnail?.darkData)).toBe("dark-png");
    const saved = await db.boards.get(board.id);
    expect(saved?.thumbnailHash).toBe(saved?.sceneHash);
    await controller.flush({ final: true });
    expect(renderThumbnail).toHaveBeenCalledTimes(1);
  });

  it("warns once when crossing the freehand threshold", async () => {
    const { controller, onFreedrawWarning } = await setup({ freedrawCount: 799 });
    const strokes = Array.from({ length: 800 }, () => freedrawEl());
    controller.handleChange(strokes, appState(), {});
    await controller.flush();
    controller.handleChange([...strokes, freedrawEl()], appState(), {});
    await controller.flush();
    expect(onFreedrawWarning).toHaveBeenCalledTimes(1);
    expect(onFreedrawWarning).toHaveBeenCalledWith(800);
  });

  it("retries a failed save on flush", async () => {
    const { board, controller, statuses } = await setup();
    const put = vi.spyOn(db.scenes, "put").mockRejectedValueOnce(new Error("QuotaExceededError"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    controller.handleChange([el({ type: "rectangle" })], appState(), {});
    await controller.flush();
    expect(statuses.at(-1)).toBe("error");

    await controller.flush();
    expect(statuses.at(-1)).toBe("saved");
    expect((await db.scenes.get(board.id))?.elements).toHaveLength(1);
    put.mockRestore();
  });

  it("ignores changes after dispose", async () => {
    const { board, controller } = await setup();
    await controller.dispose();
    controller.handleChange([el({ type: "rectangle" })], appState(), {});
    await controller.flush();
    expect((await db.scenes.get(board.id))?.elements).toEqual([]);
  });
});
