import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BOARD_FIELDS,
  compareElementOrder,
  compareStamps,
  compactTombstone,
  elementWins,
  encodeStamp,
  INITIAL_CLOCK,
  latestUpdate,
  mergeBoards,
  mergeElementMaps,
  mergeFolders,
  parseStamp,
  pushRequestSchema,
  receive,
  referencedFileId,
  stampOf,
  type SyncBoard,
  type SyncElement,
  type SyncFolder,
  syncElementSchema,
  tick,
  toElementMap,
  ZERO_STAMP,
} from "../src/index.js";

const elementArb: fc.Arbitrary<SyncElement> = fc.record({
  id: fc.constantFrom("a", "b", "c", "d"),
  type: fc.constant("rectangle"),
  version: fc.integer({ min: 1, max: 5 }),
  versionNonce: fc.integer({ min: 0, max: 3 }),
  isDeleted: fc.boolean(),
  index: fc.constantFrom("a0", "a1", "a2"),
});

const mergeAll = (batches: SyncElement[][]) =>
  batches.reduce((acc, batch) => mergeElementMaps(acc, batch).merged, new Map<string, SyncElement>());

const canonical = (map: Map<string, SyncElement>) =>
  [...map.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map((e) => [e.id, e.version, e.versionNonce, e.isDeleted]);

describe("element merge", () => {
  it("prefers the higher version, then the lower nonce", () => {
    expect(elementWins({ version: 2, versionNonce: 9 }, { version: 1, versionNonce: 0 })).toBe(true);
    expect(elementWins({ version: 1, versionNonce: 0 }, { version: 2, versionNonce: 9 })).toBe(false);
    expect(elementWins({ version: 2, versionNonce: 1 }, { version: 2, versionNonce: 5 })).toBe(true);
    expect(elementWins({ version: 2, versionNonce: 5 }, { version: 2, versionNonce: 1 })).toBe(false);
    expect(elementWins({ version: 2, versionNonce: 5 }, { version: 2, versionNonce: 5 })).toBe(false);
    expect(elementWins({ version: 1, versionNonce: 5 }, undefined)).toBe(true);
  });

  it("gives the same result in any order of arrival", () => {
    fc.assert(
      fc.property(fc.array(fc.array(elementArb, { maxLength: 6 }), { maxLength: 5 }), (batches) => {
        const forward = canonical(mergeAll(batches));
        const backward = canonical(mergeAll([...batches].reverse()));
        const flattened = canonical(mergeAll([batches.flat().reverse()]));
        expect(backward).toEqual(forward);
        expect(flattened).toEqual(forward);
      }),
    );
  });

  it("is idempotent", () => {
    fc.assert(
      fc.property(fc.array(elementArb, { maxLength: 8 }), (batch) => {
        const once = mergeAll([batch]);
        const twice = mergeAll([batch, batch]);
        expect(canonical(twice)).toEqual(canonical(once));
        expect(mergeElementMaps(once, batch).changed).toEqual([]);
      }),
    );
  });

  it("lets a later edit beat a delete and a later delete beat an edit", () => {
    const edit = { id: "a", type: "rectangle", version: 3, versionNonce: 1, isDeleted: false };
    const del = { id: "a", type: "rectangle", version: 2, versionNonce: 1, isDeleted: true };
    expect(mergeAll([[del], [edit]]).get("a")?.isDeleted).toBe(false);
    expect(mergeAll([[edit], [{ ...del, version: 4 }]]).get("a")?.isDeleted).toBe(true);
  });

  it("orders like Excalidraw: index, then id", () => {
    const elements = [
      { id: "b", index: "a1" },
      { id: "a", index: "a1" },
      { id: "c", index: "a0" },
      { id: "d", index: null },
    ];
    expect([...elements].sort(compareElementOrder).map((e) => e.id)).toEqual(["d", "c", "a", "b"]);
  });

  it("compacts tombstones to what the merge needs", () => {
    const element = syncElementSchema.parse({
      id: "a",
      type: "freedraw",
      version: 4,
      versionNonce: 7,
      isDeleted: true,
      index: "a3",
      points: [[0, 0], [1, 1]],
    });
    expect(compactTombstone(element)).toEqual({ id: "a", type: "freedraw", version: 4, versionNonce: 7, isDeleted: true, index: "a3" });
  });

  it("keeps unknown element fields when validating", () => {
    const parsed = syncElementSchema.parse({ id: "a", type: "text", version: 1, versionNonce: 1, isDeleted: false, text: "hola" });
    expect(parsed).toMatchObject({ text: "hola" });
  });

  it("finds image files only on visible image elements", () => {
    const base = { id: "i", type: "image", version: 1, versionNonce: 1, isDeleted: false, fileId: "f1" };
    expect(referencedFileId(base)).toBe("f1");
    expect(referencedFileId({ ...base, isDeleted: true })).toBeNull();
    expect(referencedFileId({ ...base, type: "rectangle" })).toBeNull();
  });

  it("takes the content date from the latest element update", () => {
    expect(latestUpdate([{ updated: 5 }, { updated: 9 }, {}], 1)).toBe(9);
    expect(latestUpdate([], 3)).toBe(3);
  });

  it("maps elements by id", () => {
    expect([...toElementMap([{ id: "x" }, { id: "y" }]).keys()]).toEqual(["x", "y"]);
  });
});

describe("hybrid logical clock", () => {
  it("encodes stamps that sort as text in time order", () => {
    const stamps = [encodeStamp(2, 0, "z"), encodeStamp(10, 0, "a"), encodeStamp(10, 1, "a"), encodeStamp(10, 1, "b")];
    expect([...stamps].sort()).toEqual(stamps);
    expect(parseStamp(stamps[2]!)).toEqual({ ms: 10, counter: 1, deviceId: "a" });
    expect(parseStamp("nope")).toBeNull();
  });

  it("is monotonic even when the wall clock goes back", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1_000 }), { minLength: 1, maxLength: 50 }), (times) => {
        let state = INITIAL_CLOCK;
        let previous = ZERO_STAMP;
        for (const now of times) {
          state = tick(state, now);
          const stamp = stampOf(state, "dev");
          expect(compareStamps(stamp, previous)).toBe(1);
          previous = stamp;
        }
      }),
    );
  });

  it("writes after a received stamp win against it", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: 0, max: 10_000 }), (remoteMs, now) => {
        const remote = encodeStamp(remoteMs, 3, "remote");
        const state = tick(receive(INITIAL_CLOCK, remote, now), now);
        expect(compareStamps(stampOf(state, "local"), remote)).toBe(1);
      }),
    );
  });

  it("treats a missing stamp as the oldest", () => {
    expect(compareStamps(undefined, encodeStamp(0, 0, "a"))).toBe(-1);
  });
});

function board(overrides: Partial<SyncBoard> = {}, stamp = encodeStamp(1, 0, "a")): SyncBoard {
  return {
    id: "b1",
    title: "Tablero",
    folderId: null,
    tagIds: [],
    favoritedAt: null,
    trashedAt: null,
    createdAt: 100,
    contentUpdatedAt: 100,
    appState: {},
    clocks: Object.fromEntries(BOARD_FIELDS.map((f) => [f, stamp])) as SyncBoard["clocks"],
    ...overrides,
  };
}

describe("record merge", () => {
  it("keeps concurrent edits to different fields", () => {
    const base = board();
    const renamed = { ...base, title: "Nuevo", clocks: { ...base.clocks, title: encodeStamp(5, 0, "a") } };
    const moved = { ...base, folderId: "f1", clocks: { ...base.clocks, folderId: encodeStamp(6, 0, "b") } };
    const merged = mergeBoards(renamed, moved);
    expect(merged).toMatchObject({ title: "Nuevo", folderId: "f1" });
    expect(mergeBoards(moved, renamed)).toEqual(merged);
  });

  it("is commutative and idempotent per field", () => {
    const stampArb = fc.integer({ min: 1, max: 20 }).chain((ms) =>
      fc.constantFrom("a", "b").map((device) => encodeStamp(ms, 0, device)),
    );
    const boardArb = fc.record({ title: fc.string({ maxLength: 3 }), titleClock: stampArb, fav: fc.option(fc.integer()), favClock: stampArb });
    fc.assert(
      fc.property(boardArb, boardArb, (x, y) => {
        const make = (v: typeof x) => {
          const b = board();
          return { ...b, title: v.title, favoritedAt: v.fav, clocks: { ...b.clocks, title: v.titleClock, favoritedAt: v.favClock } };
        };
        const [a, b] = [make(x), make(y)];
        // Con sellos iguales el valor también es igual en la vida real (misma escritura).
        fc.pre(a.clocks.title !== b.clocks.title || a.title === b.title);
        fc.pre(a.clocks.favoritedAt !== b.clocks.favoritedAt || a.favoritedAt === b.favoritedAt);
        expect(mergeBoards(a, b)).toEqual(mergeBoards(b, a));
        expect(mergeBoards(mergeBoards(a, b), b)).toEqual(mergeBoards(a, b));
      }),
    );
  });

  it("lets a folder delete win over a later rename", () => {
    const folder: SyncFolder = {
      id: "f1",
      name: "A",
      position: 0,
      createdAt: 1,
      clocks: { name: encodeStamp(1, 0, "a"), position: encodeStamp(1, 0, "a") },
      deleted: false,
    };
    const deleted = { ...folder, deleted: true };
    const renamed = { ...folder, name: "B", clocks: { ...folder.clocks, name: encodeStamp(9, 0, "b") } };
    expect(mergeFolders(deleted, renamed)).toMatchObject({ deleted: true, name: "B" });
  });

  it("keeps the earliest creation and the latest content date", () => {
    expect(mergeBoards(board({ createdAt: 5, contentUpdatedAt: 50 }), board({ createdAt: 3, contentUpdatedAt: 40 }))).toMatchObject({
      createdAt: 3,
      contentUpdatedAt: 50,
    });
  });
});

describe("protocol", () => {
  it("rejects pushes with malformed clocks", () => {
    const request = { epoch: null, boards: [{ ...board(), clocks: { ...board().clocks, title: "yesterday" } }], folders: [], tags: [], library: [], scenes: [], purges: [] };
    expect(pushRequestSchema.safeParse(request).success).toBe(false);
  });
});
