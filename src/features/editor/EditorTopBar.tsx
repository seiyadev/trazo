import { AlertTriangle, ArrowLeft, Check, Eye, Loader2 } from "lucide-react";

import { useT, type Messages } from "@/i18n";
import { cn } from "@/lib/cn";
import type { SaveStatus } from "@/lib/excalidraw/save-controller";

export type EditorStatus = SaveStatus | "readonly";

const STATUS: Record<
  EditorStatus,
  { label: (t: Messages) => string; Icon: typeof Check; className: string; spin?: boolean }
> = {
  saved: { label: (t) => t.editor.status.saved, Icon: Check, className: "text-fg-muted" },
  pending: { label: (t) => t.editor.status.saving, Icon: Loader2, className: "text-fg-muted", spin: true },
  saving: { label: (t) => t.editor.status.saving, Icon: Loader2, className: "text-fg-muted", spin: true },
  error: { label: (t) => t.editor.status.error, Icon: AlertTriangle, className: "text-error" },
  readonly: { label: (t) => t.editor.status.readonly, Icon: Eye, className: "text-warning" },
};

/** Isla de Excalidraw: mismo fondo y sombra que su barra de herramientas. */
const island = "h-9 rounded-lg bg-(--island-bg-color) shadow-(--shadow-island)";
const islandButton = cn(
  island,
  "relative cursor-pointer text-fg-default transition-colors duration-(--dur-fast) hover:text-accent-bright",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
  // 36px visibles + área táctil de 44px.
  "pointer-coarse:after:absolute pointer-coarse:after:-inset-1",
);

interface EditorTopBarProps {
  title: string;
  status: EditorStatus;
  compact: boolean;
  onBack: () => void;
  /** Ausente en modo de solo lectura. */
  onRename?: () => void;
}

/**
 * Lo renderiza renderTopRightUI de Excalidraw, por lo que queda sobre el canvas:
 * usa las variables island de Excalidraw para integrarse con su barra de
 * herramientas. El título es un botón (no un input): los campos de texto sobre
 * el canvas activan Scribble en iPad.
 */
export function EditorTopBar({ title, status, compact, onBack, onRename }: EditorTopBarProps) {
  const t = useT();
  const { label, Icon, className, spin } = STATUS[status];

  return (
    <div className="flex items-center gap-2" data-testid="editor-top-bar">
      {/* Salida visible y directa: el menú ☰ de Excalidraw no es un lugar evidente para "volver". */}
      <button
        type="button"
        onClick={onBack}
        aria-label={compact ? t.common.boards : undefined}
        className={cn(islandButton, "flex items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <ArrowLeft size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.common.boards}
      </button>
      {/* Indicador visual, sin región viva: los cambios "Guardando…/Guardado" en cada trazo serían
          ruido para un lector de pantalla. Los errores y su recuperación se anuncian con toasts. */}
      <span
        data-testid="save-status"
        data-status={status}
        className={cn(island, "flex items-center gap-1.5 px-2.5 font-mono text-label", className)}
      >
        <Icon size={14} strokeWidth={1.75} className={spin ? "motion-safe:animate-spin" : undefined} aria-hidden />
        <span className={compact ? "sr-only" : undefined}>{label(t)}</span>
      </span>
      {onRename ? (
        <button
          type="button"
          onClick={onRename}
          // El texto visible sigue siendo parte del nombre (WCAG 2.5.3, label in name).
          aria-label={t.board.rename(title)}
          className={cn(
            islandButton,
            "max-w-[min(36vw,280px)] truncate px-3 font-display text-body-sm font-medium",
          )}
        >
          {title}
        </button>
      ) : (
        <span
          className={cn(
            island,
            "max-w-[min(36vw,280px)] truncate px-3 font-display text-body-sm leading-9 font-medium text-fg-default",
          )}
        >
          {title}
        </span>
      )}
    </div>
  );
}
