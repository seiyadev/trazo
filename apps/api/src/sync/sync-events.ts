import { Injectable, Logger } from "@nestjs/common";
import type { SyncElement } from "@trazo/shared";

/** Lo que cambió con un `rev` confirmado (después del commit). */
export interface SyncChange {
  ownerId: string;
  rev: number;
  /** Elementos que ganaron el merge, por tablero. */
  scenes: { boardId: string; elements: SyncElement[] }[];
  /** Tableros borrados definitivamente con este `rev`. */
  purged: string[];
  /** Sala que originó el cambio (no se le devuelve su propio eco). */
  roomId?: string;
}

type Listener = (change: SyncChange) => void;

/**
 * Avisos dentro del proceso: el sync publica y las salas y el canal de avisos escuchan, sin
 * dependencia circular entre servicios. Un oyente que falla no afecta al resto.
 */
@Injectable()
export class SyncEvents {
  private readonly logger = new Logger(SyncEvents.name);
  private readonly listeners = new Set<Listener>();

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(change: SyncChange): void {
    for (const listener of this.listeners) {
      try {
        listener(change);
      } catch (error) {
        this.logger.error({ err: error }, "sync listener failed");
      }
    }
  }
}
