import { dataURLToBlob } from "@/lib/blob";
import { type AppErrorCode, isAppError } from "@/lib/errors";
import { missingImageIds, toBinaryFile } from "@/lib/excalidraw/remote-files";
import type { BinaryFileData, BinaryFiles } from "@/lib/excalidraw/types";

export interface RoomFileTransport {
  /** `null` si quien agregó la imagen aún no termina de subirla. */
  fetch(fileId: string): Promise<Blob | null>;
  upload(fileId: string, blob: Blob): Promise<void>;
}

/** Espera entre intentos por una imagen que aún no está en el servidor. */
export const FILE_RETRY_MS = 2000;
/** Tras estos intentos se deja de esperar; el siguiente cambio que la use la vuelve a pedir. */
export const FILE_MAX_ATTEMPTS = 15;

/** Rechazos que no cambian al reintentar: la imagen no se comparte. */
const FINAL_UPLOAD_ERRORS: ReadonlySet<AppErrorCode> = new Set(["room/images-off", "room/images-quota", "room/image-unsupported"]);

/**
 * Imágenes de una sala: baja las que usan los elementos recibidos y sube las que se agregaron
 * aquí, para que el resto las vea. Cada id se pide o sube una sola vez.
 */
export class RoomFiles {
  private readonly known = new Set<string>();
  private readonly attempts = new Map<string, number>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private stopped = false;
  private readonly transport: RoomFileTransport;
  private readonly onFile: (file: BinaryFileData) => void;
  private readonly onRejected: (fileId: string, code: AppErrorCode) => void;

  constructor(
    transport: RoomFileTransport,
    onFile: (file: BinaryFileData) => void,
    onRejected: (fileId: string, code: AppErrorCode) => void = () => {},
  ) {
    this.transport = transport;
    this.onFile = onFile;
    this.onRejected = onRejected;
  }

  load(elements: readonly unknown[], has: (fileId: string) => boolean): void {
    for (const id of missingImageIds(elements, this.known)) {
      this.known.add(id);
      if (!has(id)) void this.fetch(id);
    }
  }

  /** `sent`: lo que se acaba de mandar a la sala; `files`: los archivos del editor. */
  upload(sent: readonly unknown[], files: BinaryFiles): void {
    for (const id of missingImageIds(sent, this.known)) {
      const file = files[id];
      if (!file) continue;
      this.known.add(id);
      void dataURLToBlob(file.dataURL)
        .then((blob) => this.transport.upload(id, blob))
        .catch((error: unknown) => {
          // Un rechazo definitivo no se reintenta en cada cambio: se avisa una vez.
          if (isAppError(error) && FINAL_UPLOAD_ERRORS.has(error.code)) {
            if (!this.stopped) this.onRejected(id, error.code);
            return;
          }
          this.known.delete(id);
        });
    }
  }

  stop(): void {
    this.stopped = true;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  private async fetch(id: string): Promise<void> {
    try {
      const blob = await this.transport.fetch(id);
      if (this.stopped) return;
      if (blob) {
        this.onFile(await toBinaryFile(id, blob));
        return;
      }
    } catch {
      // Red caída o error del servidor: se reintenta igual que una imagen que aún no sube.
    }
    if (this.stopped) return;
    const attempts = (this.attempts.get(id) ?? 0) + 1;
    this.attempts.set(id, attempts);
    if (attempts >= FILE_MAX_ATTEMPTS) {
      this.known.delete(id);
      this.attempts.delete(id);
      return;
    }
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.stopped) void this.fetch(id);
    }, FILE_RETRY_MS);
    this.timers.add(timer);
  }
}
