import { ArrowLeft, CopyPlus, Eye } from "lucide-react";

import { island, islandButton } from "@/features/editor/island";
import { useT } from "@/i18n";
import { cn } from "@/lib/cn";

interface SharedTopBarProps {
  title: string;
  compact: boolean;
  onBack: () => void;
  onSaveCopy: () => void;
}

/** Barra del visor (sobre el canvas, como la del editor): volver, aviso de solo lectura, título y copia. */
export function SharedTopBar({ title, compact, onBack, onSaveCopy }: SharedTopBarProps) {
  const t = useT();

  return (
    <div className="flex items-center gap-2" data-testid="shared-top-bar">
      <button
        type="button"
        onClick={onBack}
        aria-label={compact ? t.common.boards : undefined}
        className={cn(islandButton, "flex items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <ArrowLeft size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.common.boards}
      </button>
      <span className={cn(island, "flex items-center gap-1.5 px-2.5 font-mono text-label text-warning")}>
        <Eye size={14} strokeWidth={1.75} aria-hidden />
        <span className={compact ? "sr-only" : undefined}>{t.share.viewer.readonly}</span>
      </span>
      <span
        className={cn(
          island,
          "max-w-[min(36vw,280px)] truncate px-3 font-display text-body-sm leading-9 font-medium text-fg-default",
        )}
      >
        {title}
      </span>
      <button
        type="button"
        onClick={onSaveCopy}
        aria-label={compact ? t.share.viewer.saveCopy : undefined}
        className={cn(islandButton, "flex items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <CopyPlus size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.share.viewer.saveCopy}
      </button>
    </div>
  );
}
