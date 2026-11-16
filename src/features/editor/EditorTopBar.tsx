import { AlertTriangle, Check, Eye, Loader2 } from "lucide-react";

import { cn } from "@/lib/cn";
import type { SaveStatus } from "@/lib/excalidraw/save-controller";

export type EditorStatus = SaveStatus | "readonly";

const STATUS: Record<EditorStatus, { label: string; Icon: typeof Check; className: string; spin?: boolean }> = {
  saved: { label: "Guardado", Icon: Check, className: "text-fg-subtle" },
  pending: { label: "Guardando…", Icon: Loader2, className: "text-fg-subtle", spin: true },
  saving: { label: "Guardando…", Icon: Loader2, className: "text-fg-subtle", spin: true },
  error: { label: "Error al guardar", Icon: AlertTriangle, className: "text-error" },
  readonly: { label: "Solo lectura", Icon: Eye, className: "text-warning" },
};

interface EditorTopBarProps {
  title: string;
  status: EditorStatus;
  compact: boolean;
  /** Absent in read-only mode. */
  onRename?: () => void;
}

/**
 * Rendered by Excalidraw's renderTopRightUI, so it sits on the canvas: it uses
 * Excalidraw's island variables to blend with its toolbar. The title is a
 * button (not an input): text fields over the canvas trigger iPad Scribble.
 */
export function EditorTopBar({ title, status, compact, onRename }: EditorTopBarProps) {
  const { label, Icon, className, spin } = STATUS[status];

  return (
    <div className="flex items-center gap-2" data-testid="editor-top-bar">
      <span
        role="status"
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-lg bg-(--island-bg-color) px-2.5 font-mono text-mono-sm shadow-(--shadow-island)",
          className,
        )}
      >
        <Icon size={14} strokeWidth={1.75} className={spin ? "animate-spin" : undefined} aria-hidden />
        <span className={compact ? "sr-only" : undefined}>{label}</span>
      </span>
      {onRename ? (
        <button
          type="button"
          onClick={onRename}
          // Visible text stays part of the name (WCAG 2.5.3 label in name).
          aria-label={`Renombrar “${title}”`}
          title="Renombrar tablero"
          className={cn(
            "relative h-9 max-w-[min(36vw,280px)] cursor-pointer truncate rounded-lg bg-(--island-bg-color) px-3 font-display text-body-sm font-medium text-fg-default shadow-(--shadow-island)",
            "transition-colors duration-(--dur-fast) hover:text-accent-bright",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
            "pointer-coarse:after:absolute pointer-coarse:after:-inset-1",
          )}
        >
          {title}
        </button>
      ) : (
        <span className="h-9 max-w-[min(36vw,280px)] truncate rounded-lg bg-(--island-bg-color) px-3 font-display text-body-sm leading-9 font-medium text-fg-default shadow-(--shadow-island)">
          {title}
        </span>
      )}
    </div>
  );
}
