import fc from "fast-check";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { bytesToBase64 } from "../src/backup/base64.js";
import {
  BACKUP_MANIFEST,
  backupFileName,
  boardFilePath,
  buildBackupArchive,
  parseExcalidrawFile,
  safeFileName,
  sceneVersionHash,
  serializeExcalidrawFile,
} from "../src/index.js";

describe("bytesToBase64", () => {
  it("matches Node's encoder for any bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), (bytes) => {
        expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
      }),
    );
  });

  it("encodes across chunk boundaries", () => {
    const bytes = new Uint8Array(3 * 0x4000 * 2 + 5).map((_, i) => i % 251);
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});

describe(".excalidraw files", () => {
  it("drops deleted elements and fills the grid defaults", () => {
    const text = serializeExcalidrawFile(
      {
        elements: [{ id: "a", isDeleted: false }, { id: "b", isDeleted: true }],
        appState: { viewBackgroundColor: "#000" },
        files: [{ id: "f1" }],
      },
      "https://example.test",
    );
    const data = JSON.parse(text) as Record<string, unknown>;
    expect(data).toMatchObject({
      type: "excalidraw",
      version: 2,
      source: "https://example.test",
      elements: [{ id: "a" }],
      appState: { gridSize: 20, gridStep: 5, gridModeEnabled: false, viewBackgroundColor: "#000" },
      files: { f1: { id: "f1" } },
    });
    expect(parseExcalidrawFile(text)?.elements).toEqual([{ id: "a", isDeleted: false }]);
  });

  it("rejects anything that is not an .excalidraw", () => {
    expect(parseExcalidrawFile("not json")).toBeNull();
    expect(parseExcalidrawFile(JSON.stringify({ type: "other", elements: [] }))).toBeNull();
  });
});

describe("backup archive", () => {
  it("writes the manifest, one scene per board and thumbnails", () => {
    const { zip, boardCount } = buildBackupArchive({
      exportedAt: Date.UTC(2026, 0, 2),
      origin: "https://example.test",
      boards: [
        {
          entry: {
            id: "b1",
            title: "Plan: Q1/Q2",
            folderId: null,
            tagIds: [],
            favoritedAt: null,
            createdAt: 1,
            updatedAt: 2,
            openedAt: 3,
            deletedAt: null,
            sceneHash: 0,
            thumbnailHash: null,
            freedrawCount: 0,
          },
          sceneJson: "{}",
          thumbnail: new Uint8Array([1, 2, 3]),
        },
      ],
      folders: [],
      tags: [],
      libraryItems: [],
    });
    expect(boardCount).toBe(1);
    const entries = unzipSync(zip);
    const manifest = JSON.parse(strFromU8(entries[BACKUP_MANIFEST]!)) as { boards: { file: string; thumbnail: string }[]; library?: string };
    expect(manifest.boards[0]).toMatchObject({ file: boardFilePath("Plan: Q1/Q2", "b1"), thumbnail: "thumbnails/b1.png" });
    expect(manifest.library).toBeUndefined();
    expect(Object.keys(entries).sort()).toEqual(["boards/Plan Q1 Q2--b1.excalidraw", "thumbnails/b1.png", "trazo.json"]);
  });

  it("names files safely", () => {
    expect(safeFileName('  a/b\\c:*?"<>|  ')).toBe("a b c");
    expect(safeFileName("")).toBe("board");
    expect(backupFileName(Date.UTC(2026, 11, 10, 23))).toBe("trazo-backup-2026-12-10.zip");
  });

  it("hashes scenes like Excalidraw (djb2 over versionNonce)", () => {
    expect(sceneVersionHash([])).toBe(5381);
    expect(sceneVersionHash([{ versionNonce: 1 }, { versionNonce: 2 }])).toBe(((5381 * 33 + 1) * 33 + 2) >>> 0);
  });
});
