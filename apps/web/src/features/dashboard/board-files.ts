/**
 * Importación/exportación desde el dashboard. Todo lo que necesita Excalidraw (leer
 * imágenes con escenas incrustadas, renderizar PNG/SVG, miniaturas) carga el
 * adapter bajo demanda, de modo que el bundle del dashboard queda libre de Excalidraw.
 */
import { restoreBackup, type RestoreResult } from "@/lib/backup/backup";
import { serializeExcalidrawFile } from "@/lib/backup/excalidraw-file";
import { downloadBlob, safeFileName } from "@/lib/blob";
import { createBoardFromScene, getSceneRecord } from "@/lib/db/boards";
import { getFileRecords } from "@/lib/db/files";
import { loadLibraryItems, saveLibraryItems } from "@/lib/db/meta";
import type { Board, FolderId } from "@/lib/db/types";
import { binaryFilesMap, toBinaryFiles, toFileRecords } from "@/lib/excalidraw/scene-utils";
import { AppError } from "@/lib/errors";
import { collectFileIds } from "@/lib/search";

const loadAdapter = () => import("@/lib/excalidraw/adapter");

/** Precarga el chunk del editor (hover/foco en una tarjeta) para que abrir un tablero se sienta instantáneo. */
export function preloadEditor() {
  void import("@/features/editor/EditorPage");
}

async function boardContent(board: Board) {
  const scene = await getSceneRecord(board.id);
  if (!scene) throw new AppError("board/no-content");
  const files = await toBinaryFiles(await getFileRecords(scene.fileIds));
  return { scene, files };
}

export async function exportBoardFile(board: Board): Promise<void> {
  const { scene, files } = await boardContent(board);
  const json = serializeExcalidrawFile({ elements: scene.elements, appState: scene.appState, files });
  downloadBlob(new Blob([json], { type: "application/vnd.excalidraw+json" }), `${safeFileName(board.title)}.excalidraw`);
}

export async function exportBoardImage(board: Board, format: "png" | "svg"): Promise<void> {
  const [{ scene, files }, adapter] = await Promise.all([boardContent(board), loadAdapter()]);
  if (scene.elements.length === 0) throw new AppError("board/empty");
  const blob = await adapter.exportImage(format, scene.elements, scene.appState, binaryFilesMap(files));
  downloadBlob(blob, `${safeFileName(board.title)}.${format}`);
}

const IMPORT_EXTENSIONS = /\.(excalidraw\.png|excalidraw\.svg|excalidraw|excalidrawlib|json|png|svg|zip)$/i;

export const IMPORT_ACCEPT =
  ".excalidraw,.excalidrawlib,.json,.png,.svg,.zip,application/json,image/png,image/svg+xml,application/zip";

function titleFromFileName(name: string): string {
  return name.replace(IMPORT_EXTENSIONS, "").replace(/[-_]+/g, " ").trim();
}

export interface ImportSummary {
  boards: Board[];
  libraryItems: number;
  backups: RestoreResult[];
  /** El error se traduce en la UI (errorMessage); lo desconocido se muestra como formato no reconocido. */
  failed: { name: string; error: unknown }[];
}

export function isBackupFile(file: File): boolean {
  return /\.zip$/i.test(file.name) || file.type === "application/zip";
}

/** Cada archivo de escena se convierte en un tablero nuevo; .zip restaura un respaldo; .excalidrawlib se une a la biblioteca. */
export async function importFiles(files: readonly File[], folderId: FolderId | null): Promise<ImportSummary> {
  const summary: ImportSummary = { boards: [], libraryItems: 0, backups: [], failed: [] };

  for (const file of files) {
    try {
      if (isBackupFile(file)) {
        summary.backups.push(await restoreBackup(file));
        continue;
      }
      const adapter = await loadAdapter();
      const parsed = await adapter.parseImport(file);
      if (parsed.kind === "library") {
        const current = await loadLibraryItems();
        const merged = adapter.mergeLibraryItems(current, parsed.libraryItems);
        summary.libraryItems += merged.length - current.length;
        await saveLibraryItems(merged);
        continue;
      }
      const filesMap = binaryFilesMap(parsed.files);
      const records = await toFileRecords(filesMap, collectFileIds(parsed.elements));
      const thumbnail =
        parsed.elements.length > 0
          ? await adapter.renderThumbnail(parsed.elements, parsed.appState, filesMap).catch(() => null)
          : null;
      summary.boards.push(
        await createBoardFromScene({
          title: titleFromFileName(file.name),
          folderId,
          elements: parsed.elements,
          appState: parsed.appState,
          files: records,
          sceneHash: parsed.hash,
          thumbnail,
        }),
      );
    } catch (error) {
      summary.failed.push({ name: file.name, error });
    }
  }
  return summary;
}
