import { describe, expect, it } from "vitest";

import { nextStamp, enqueue, observeStamps } from "@/lib/sync/local-writes";
import { db } from "@/lib/db/schema";
import { sceneVersionHash } from "@/lib/sync/scene-hash";
import { mergeScene } from "@/lib/sync/scene-merge";
import { compareStamps, encodeStamp } from "@trazo/shared";

import { resetDb, textEl } from "./helpers";

describe("sceneVersionHash", () => {
  it("matches Excalidraw's djb2 over versionNonce", () => {
    expect(sceneVersionHash([])).toBe(5381);
    expect(sceneVersionHash([{ versionNonce: 1 }, { versionNonce: 2 }])).toBe(5859944);
    // Desbordes de 32 bits como `(hash << 5) + hash + nonce`, sin signo al final.
    let reference = 5381;
    const nonces = [2 ** 31 - 1, -5, 123456789, 987654321];
    for (const nonce of nonces) reference = (reference << 5) + reference + nonce;
    expect(sceneVersionHash(nonces.map((versionNonce) => ({ versionNonce })))).toBe(reference >>> 0);
  });
});

describe("mergeScene", () => {
  const a = textEl("a", { index: "a0" });
  const b = textEl("b", { index: "a1" });

  it("keeps stored elements the incoming side did not know about, in index order", () => {
    const result = mergeScene({ stored: [b], tombstones: [], incoming: [a] });
    expect(result.visible.map((element) => element.id)).toEqual([a.id, b.id]);
    expect(result.changed).toEqual([a]);
  });

  it("lets a tombstone beat an older version and records new ones", () => {
    const tomb = { ...a, isDeleted: true, version: 2 } as never;
    expect(mergeScene({ stored: [], tombstones: [tomb], incoming: [a] }).visible).toEqual([]);
    const deleted = mergeScene({ stored: [a], tombstones: [], incoming: [{ ...a, isDeleted: true, version: 2 }] });
    expect(deleted.visible).toEqual([]);
    expect(deleted.newTombstones.map((element) => element.id)).toEqual([a.id]);
  });

  it("revives an element edited after its deletion", () => {
    const tomb = { ...a, isDeleted: true, version: 2 } as never;
    const result = mergeScene({ stored: [], tombstones: [tomb], incoming: [{ ...a, version: 3 }] });
    expect(result.visible.map((element) => element.version)).toEqual([3]);
    expect(result.revivedIds).toEqual([a.id]);
  });

  it("ignores elements created and deleted before any save", () => {
    const result = mergeScene({ stored: [], tombstones: [], incoming: [{ ...a, isDeleted: true }] });
    expect(result.changed).toEqual([]);
  });

  it("reports incoming versions that lost against a different stored one", () => {
    const result = mergeScene({ stored: [{ ...a, version: 5 }], tombstones: [], incoming: [{ ...a, version: 4 }] });
    expect(result.lost).toHaveLength(1);
  });
});

describe("local writes", () => {
  it("issues increasing stamps and moves past remote ones", async () => {
    await resetDb();
    const first = await db.transaction("rw", db.meta, () => nextStamp(1000));
    const second = await db.transaction("rw", db.meta, () => nextStamp(1000));
    expect(compareStamps(second, first)).toBeGreaterThan(0);
    const remote = encodeStamp(9_000_000, 3, "zzz");
    await db.transaction("rw", db.meta, () => observeStamps([remote], 1000));
    const third = await db.transaction("rw", db.meta, () => nextStamp(1000));
    expect(compareStamps(third, remote)).toBeGreaterThan(0);
  });

  it("bumps the outbox sequence on every write to the same entity", async () => {
    await resetDb();
    await db.transaction("rw", db.outbox, () => enqueue("board", "b1"));
    await db.transaction("rw", db.outbox, () => enqueue("board", "b1"));
    expect(await db.outbox.get("board:b1")).toMatchObject({ seq: 2 });
  });
});
