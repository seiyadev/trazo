import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { ServerMessage } from "@trazo/shared";
import { SyncEvents } from "../sync/sync-events.js";

export interface PokeTarget {
  send(message: ServerMessage): void;
}

/** Conexiones de sync abiertas por usuario: cada `rev` nuevo les avisa para que hagan pull. */
@Injectable()
export class SyncPokes implements OnModuleInit, OnModuleDestroy {
  private readonly targets = new Map<string, Set<PokeTarget>>();
  private stopListening: (() => void) | null = null;

  constructor(private readonly events: SyncEvents) {}

  onModuleInit(): void {
    this.stopListening = this.events.on(({ ownerId, rev }) => {
      for (const target of this.targets.get(ownerId) ?? []) target.send({ type: "poke", rev });
    });
  }

  onModuleDestroy(): void {
    this.stopListening?.();
  }

  add(userId: string, target: PokeTarget): void {
    const set = this.targets.get(userId) ?? new Set();
    set.add(target);
    this.targets.set(userId, set);
  }

  remove(userId: string, target: PokeTarget): void {
    const set = this.targets.get(userId);
    if (!set) return;
    set.delete(target);
    if (set.size === 0) this.targets.delete(userId);
  }
}
