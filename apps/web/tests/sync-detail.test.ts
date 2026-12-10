import { describe, expect, it } from "vitest";

import { syncDetail, syncFailedDetail } from "@/features/account/sync-detail";
import { MESSAGES } from "@/i18n/messages";
import type { SyncStatus } from "@/lib/sync/sync-store";

const t = MESSAGES["es-MX"];
const status = (patch: Partial<SyncStatus>): SyncStatus => ({ phase: "idle", lastSyncedAt: null, error: null, ...patch });

describe("syncDetail", () => {
  it("tells no network apart from a server that does not answer", () => {
    expect(syncDetail(status({ phase: "offline", error: "network/offline" }), t, "es-MX")).toBe(t.sync.offlineDetail);
    expect(syncDetail(status({ phase: "unreachable", error: "server/unavailable" }), t, "es-MX")).toBe(t.sync.unreachableDetail);
  });

  it("says the boards synced when only images failed", () => {
    expect(syncDetail(status({ phase: "error", error: "storage/upload-failed" }), t, "es-MX")).toBe(t.sync.imagesFailedDetail);
    expect(syncDetail(status({ phase: "error", error: "server/rejected" }), t, "es-MX")).toBe(t.sync.failedDetail);
  });

  it("shows the last sync otherwise", () => {
    expect(syncDetail(status({}), t, "es-MX")).toBe(t.sync.never);
    expect(syncDetail(status({ lastSyncedAt: Date.now() }), t, "es-MX")).toMatch(/^Última sincronización/);
  });
});

describe("syncFailedDetail", () => {
  it("picks the images detail only for storage failures", () => {
    expect(syncFailedDetail({ error: "storage/upload-failed" }, t)).toBe(t.sync.imagesFailedDetail);
    expect(syncFailedDetail({ error: null }, t)).toBe(t.sync.failedDetail);
  });
});
