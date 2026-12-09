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
  /** Ausente en modo de solo lectura. */
  onRename?: () => void;
}

/**
 * Lo renderiza renderTopRightUI de Excalidraw, por lo que queda sobre el canvas:
 * usa las variables island de Excalidraw para integrarse con su barra de
 * herramientas. El título es un botón (no un input): los campos de texto sobre
 * el canvas activan Scribble en iPad.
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
          // El texto visible sigue siendo parte del nombre (WCAG 2.5.3, label in name).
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
