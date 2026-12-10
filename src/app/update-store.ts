import { create } from "zustand";

interface AppUpdateState {
  /** Hay un service worker nuevo esperando. */
  ready: boolean;
  /** Activa la versión nueva y recarga (lo registra UpdatePrompt). */
  apply: (() => void) | null;
}

/**
 * El toast de "versión nueva" se puede cerrar y no vuelve: Ajustes → Acerca de lee este estado
 * para ofrecer "Actualizar" de forma permanente.
 */
export const useAppUpdate = create<AppUpdateState>(() => ({ ready: false, apply: null }));
