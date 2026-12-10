import Dexie from "dexie";
import { describe, expect, it, vi } from "vitest";

import { flushBeforeClose, registerFlushBeforeClose } from "@/lib/db/close-guard";

describe("flushBeforeClose", () => {
  it("runs every registered flush and skips unregistered ones", async () => {
    const kept = vi.fn(async () => {});
    const removed = vi.fn(async () => {});
    const unregisterKept = registerFlushBeforeClose(kept);
    registerFlushBeforeClose(removed)();
    await flushBeforeClose();
    expect(kept).toHaveBeenCalledOnce();
    expect(removed).not.toHaveBeenCalled();
    unregisterKept();
  });

  it("keeps going when one flush fails", async () => {
    const ok = vi.fn(async () => {});
    const unregisterFail = registerFlushBeforeClose(async () => {
      throw new Error("disk full");
    });
    const unregisterOk = registerFlushBeforeClose(ok);
    await expect(flushBeforeClose()).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledOnce();
    unregisterFail();
    unregisterOk();
  });

  it("gives up after the timeout so the upgrade is not blocked forever", async () => {
    const unregister = registerFlushBeforeClose(() => new Promise(() => {}));
    const started = Date.now();
    await flushBeforeClose(20);
    expect(Date.now() - started).toBeLessThan(1000);
    unregister();
  });

  it("writes pending data before another tab upgrades the database", async () => {
    const name = `close-guard-${crypto.randomUUID()}`;
    const oldTab = new Dexie(name);
    oldTab.version(1).stores({ notes: "id" });
    await oldTab.open();

    const unregister = registerFlushBeforeClose(async () => {
      await oldTab.table("notes").put({ id: "pending", text: "unsaved stroke" });
    });
    oldTab.on("versionchange", () => {
      void flushBeforeClose().finally(() => oldTab.close());
      return false;
    });

    const newTab = new Dexie(name);
    newTab.version(1).stores({ notes: "id" });
    newTab.version(2).stores({ notes: "id, text" });
    await newTab.open();

    expect(await newTab.table("notes").get("pending")).toEqual({ id: "pending", text: "unsaved stroke" });
    expect(oldTab.isOpen()).toBe(false);
    unregister();
    newTab.close();
  });
});
