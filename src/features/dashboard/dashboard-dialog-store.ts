import { create } from "zustand";

import type { Board, Folder, Tag } from "@/lib/db/types";

export type DashboardDialog =
  | { kind: "rename"; board: Board }
  | { kind: "folder"; folder?: Folder; assignTo?: Board }
  | { kind: "delete-folder"; folder: Folder }
  | { kind: "tag"; tag?: Tag; assignTo?: Board }
  | { kind: "delete-tag"; tag: Tag }
  | { kind: "purge"; boards: Board[] }
  | { kind: "empty-trash"; count: number }
  | { kind: "settings" };

interface DialogStore {
  dialog: DashboardDialog | null;
  open: (dialog: DashboardDialog) => void;
  close: () => void;
}

export const useDashboardDialog = create<DialogStore>((set) => ({
  dialog: null,
  // Diferido un tick: abrir un diálogo desde un ítem de menú mientras el menú
  // se cierra, de otro modo pierde el foco (y deja pointer-events bloqueado).
  open: (dialog) => setTimeout(() => set({ dialog }), 0),
  close: () => set({ dialog: null }),
}));

export const openDashboardDialog = (dialog: DashboardDialog) => useDashboardDialog.getState().open(dialog);
