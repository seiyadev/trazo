import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBoard, createBoardFromScene } from "@/lib/db/boards";
import { registerFlushBeforeClose } from "@/lib/db/close-guard";
import { saveBoardScene } from "@/lib/db/scenes";
import { db } from "@/lib/db/schema";
import { phaseForError, SyncRunner } from "@/lib/sync/runner";
import { prepareSync } from "@/lib/sync/state";
import { useSyncStatus } from "@/lib/sync/sync-store";

import { fileRecord, imageEl, resetDb, textEl } from "./helpers";
import { FakeSyncServer } from "./sync-fake-server";

/** Documento mínimo de Node: solo la visibilidad y sus eventos. */
class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";

  hide() {
    this.visibilityState = "hidden";
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

describe("sync runner", () => {
  let server: FakeSyncServer;
  let fakeWindow: EventTarget;
  let fakeDocument: FakeDocument;
  let runner: SyncRunner;

  beforeEach(async () => {
    await resetDb();
    server = new FakeSyncServer();
    fakeWindow = new EventTarget();
    fakeDocument = new FakeDocument();
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("document", fakeDocument);
    // Sin Web Locks: la pestaña es líder en cuanto arranca.
    vi.stubGlobal("navigator", { onLine: true });
    expect(await prepareSync("user-1")).toBe("ready");
    runner = new SyncRunner(server, { openPokes: () => () => {} });
  });

  afterEach(() => {
    runner.stop();
    vi.unstubAllGlobals();
  });

  async function startAndSettle() {
    runner.start();
    await vi.waitFor(() => expect(server.pushes.length).toBeGreaterThan(0));
    await vi.waitFor(async () => expect(await db.outbox.count()).toBe(0));
  }

  it("on hide, waits for the editor's pending save and pushes it with keepalive", async () => {
    const board = await createBoard({ title: "Al ocultar" });
    await startAndSettle();
    const pushesBefore = server.pushes.length;

    // El autoguardado del editor aún no escribió el último trazo: el flush lo escribe.
    const unregister = registerFlushBeforeClose(() =>
      saveBoardScene({
        boardId: board.id,
        elements: [textEl("último", { index: "a0" })],
        deleted: [],
        appState: {},
        sceneHash: 2,
        resolveFiles: async () => [],
      }).then(() => undefined),
    );
    fakeDocument.hide();
    await vi.waitFor(() => expect(server.pushes.length).toBe(pushesBefore + 1));
    unregister();

    expect(server.keepalive.at(-1)).toBe(true);
    expect(server.pushes.at(-1)!.scenes[0]!.elements.map((element) => element.text)).toEqual(["último"]);
    await vi.waitFor(async () => expect(await db.outbox.count()).toBe(0));
  });

  it("runs the last push once when pagehide follows visibilitychange, then stops leading", async () => {
    const board = await createBoard();
    await startAndSettle();
    const pushesBefore = server.pushes.length;
    await saveBoardScene({
      boardId: board.id,
      elements: [textEl("cierre", { index: "a0" })],
      deleted: [],
      appState: {},
      sceneHash: 3,
      resolveFiles: async () => [],
    });

    fakeDocument.hide();
    fakeWindow.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(async () => expect(await db.outbox.count()).toBe(0));
    expect(server.pushes.length).toBe(pushesBefore + 1);

    // Ya no es líder: "online" no dispara otra pasada.
    await createBoard({ title: "después" });
    fakeWindow.dispatchEvent(new Event("online"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.pushes.length).toBe(pushesBefore + 1);
  });

  it("shows a rejected image as a sync error, not as offline", async () => {
    await createBoardFromScene({
      title: "Con foto",
      elements: [imageEl("img-1")],
      appState: {},
      files: [fileRecord("img-1")],
      sceneHash: 1,
    });
    server.failPuts.set("img-1", "storage/upload-failed");
    runner.start();
    await vi.waitFor(() => expect(useSyncStatus.getState()).toMatchObject({ phase: "error", error: "storage/upload-failed" }));
  });
});

describe("phaseForError", () => {
  it("waits quietly without network or server and reports anything else", () => {
    expect(phaseForError("network/offline")).toBe("offline");
    expect(phaseForError("server/unavailable")).toBe("unreachable");
    expect(phaseForError("storage/upload-failed")).toBe("error");
    expect(phaseForError("server/rejected")).toBe("error");
  });
});

