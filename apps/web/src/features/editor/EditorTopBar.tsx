import { AlertTriangle, ArrowLeft, Check, Eye, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

import { useT, type Messages } from "@/i18n";
import { cn } from "@/lib/cn";
import type { SaveStatus } from "@/lib/excalidraw/save-controller";
import { island, islandButton } from "@/features/editor/island";
import { type RailLayout, railTitleWidth } from "@/features/editor/rail-layout";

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


interface EditorTopBarProps {
  title: string;
  status: EditorStatus;
  layout: RailLayout;
  onBack: () => void;
  /** Ausente en modo de solo lectura. */
  onRename?: () => void;
  /** La sala en vivo (quién está), si el tablero tiene una. */
  room?: ReactNode;
}

/**
 * Va junto a las herramientas de Excalidraw (renderTopRightUI) o en su propia fila debajo
 * (RailRow), según `layout`: usa las variables island de Excalidraw para integrarse con su barra.
 * Nada se parte en dos líneas; si falta espacio, solo se recorta el título. El título es un botón
 * (no un input): los campos de texto sobre el canvas activan Scribble en iPad.
 */
export function EditorTopBar({ title, status, layout, onBack, onRename, room }: EditorTopBarProps) {
  const t = useT();
  const { label, Icon, className, spin } = STATUS[status];
  const compact = !layout.labels;
  const titleWidth = railTitleWidth(layout);

  return (
    <div className="flex min-w-0 items-center gap-2 whitespace-nowrap" data-testid="editor-top-bar" data-placement={layout.placement}>
      {/* Salida visible y directa: el menú ☰ de Excalidraw no es un lugar evidente para "volver". */}
      <button
        type="button"
        onClick={onBack}
        aria-label={compact ? t.common.boards : undefined}
        className={cn(islandButton, "flex shrink-0 items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <ArrowLeft size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.common.boards}
      </button>
      {/* Indicador visual, sin región viva: los cambios "Guardando…/Guardado" en cada trazo serían
          ruido para un lector de pantalla. Los errores y su recuperación se anuncian con toasts. */}
      <span
        data-testid="save-status"
        data-status={status}
        className={cn(island, "flex shrink-0 items-center gap-1.5 px-2.5 font-mono text-label", className)}
      >
        <Icon size={14} strokeWidth={1.75} className={spin ? "motion-safe:animate-spin" : undefined} aria-hidden />
        <span className={compact ? "sr-only" : undefined}>{label(t)}</span>
      </span>
      {room}
      {onRename ? (
        <button
          type="button"
          onClick={onRename}
          // El texto visible sigue siendo parte del nombre (WCAG 2.5.3, label in name).
          aria-label={t.board.rename(title)}
          className={cn(islandButton, "min-w-0 truncate px-3 font-display text-body-sm font-medium", titleWidth)}
        >
          {title}
        </button>
      ) : (
        <span
          className={cn(island, "min-w-0 truncate px-3 font-display text-body-sm leading-9 font-medium text-fg-default", titleWidth)}
        >
          {title}
        </span>
      )}
    </div>
  );
}
