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
  // Deferred one tick: opening a dialog from a menu item while the menu is
  // closing otherwise loses focus (and leaves pointer-events locked).
  open: (dialog) => setTimeout(() => set({ dialog }), 0),
  close: () => set({ dialog: null }),
}));

export const openDashboardDialog = (dialog: DashboardDialog) => useDashboardDialog.getState().open(dialog);
