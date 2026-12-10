import { compareElementOrder, type SyncElement } from "../sync/elements.js";
import type { SyncBoard, SyncFolder, SyncLibraryItem, SyncTag } from "../sync/records.js";
import { buildBackupArchive, type BackupBoardInput } from "./archive.js";
import { bytesToBase64 } from "./base64.js";
import { type EmbeddedFile, type SceneAppState, serializeExcalidrawFile } from "./excalidraw-file.js";
import { sceneVersionHash } from "./scene-hash.js";

export interface StoredFile {
  mimeType: string;
  data: Uint8Array;
  createdAt: number;
}

export interface ServerBackupInput {
  exportedAt: number;
  origin: string;
  /** Tableros vivos (también los de la papelera, como el respaldo local). */
  boards: readonly SyncBoard[];
  elements: ReadonlyMap<string, readonly SyncElement[]>;
  folders: readonly SyncFolder[];
  tags: readonly SyncTag[];
  library: readonly SyncLibraryItem[];
  files: ReadonlyMap<string, StoredFile>;
}

function embedFiles(elements: readonly SyncElement[], files: ReadonlyMap<string, StoredFile>): EmbeddedFile[] {
  const ids = new Set(elements.flatMap((element) => (element.type === "image" && typeof element.fileId === "string" ? [element.fileId] : [])));
  return [...ids].flatMap((id) => {
    const file = files.get(id);
    return file ? [{ id, mimeType: file.mimeType, dataURL: `data:${file.mimeType};base64,${bytesToBase64(file.data)}`, created: file.createdAt }] : [];
  });
}

/**
 * Respaldo hecho por el servidor con lo sincronizado: mismo formato que "Descargar respaldo",
 * así se restaura con "Restaurar respaldo" en cualquier dispositivo.
 */
export function buildServerBackup(input: ServerBackupInput): { zip: Uint8Array; boardCount: number } {
  const boards: BackupBoardInput[] = input.boards.map((board) => {
    const visible = [...(input.elements.get(board.id) ?? [])]
      .filter((element) => !element.isDeleted)
      .sort(compareElementOrder);
    return {
      entry: {
        id: board.id,
        title: board.title,
        folderId: board.folderId,
        tagIds: board.tagIds,
        favoritedAt: board.favoritedAt,
        createdAt: board.createdAt,
        updatedAt: board.contentUpdatedAt,
        openedAt: 0,
        deletedAt: board.trashedAt,
        sceneHash: sceneVersionHash(visible),
        thumbnailHash: null,
        freedrawCount: visible.filter((element) => element.type === "freedraw").length,
        clocks: board.clocks,
      },
      sceneJson: serializeExcalidrawFile(
        { elements: visible, appState: board.appState as SceneAppState, files: embedFiles(visible, input.files) },
        input.origin,
      ),
    };
  });
  return buildBackupArchive({
    exportedAt: input.exportedAt,
    origin: input.origin,
    boards,
    folders: input.folders
      .filter((folder) => !folder.deleted)
      .map(({ id, name, position, createdAt, clocks }) => ({ id, name, order: position, createdAt, clocks })),
    tags: input.tags.filter((tag) => !tag.deleted).map(({ id, name, color, createdAt, clocks }) => ({ id, name, color, createdAt, clocks })),
    libraryItems: input.library.filter((item) => !item.deleted).map((item) => item.data),
  });
}
