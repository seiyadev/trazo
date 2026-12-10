import { FolderOpen, PenLine, SearchX, Star, Trash2 } from "lucide-react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import type { BoardFilter } from "@/features/dashboard/board-query";
import { useT } from "@/i18n";

interface EmptyStateProps {
  filter: BoardFilter;
  hasBoards: boolean;
  onCreate: () => void;
}

function Frame({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-sm place-items-center gap-3 py-16 text-center" data-testid="empty-state">
      <div className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-fg-subtle">{icon}</div>
      <h2 className="font-display text-heading text-fg-default">{title}</h2>
      {children}
    </div>
  );
}

const iconProps = { size: 20, strokeWidth: 1.75, "aria-hidden": true } as const;

/** Misma vista (papelera, carpeta, orden) sin búsqueda ni etiquetas. */
function withoutFiltersHref(filter: BoardFilter): string {
  const next = new URLSearchParams();
  if (filter.view !== "all") next.set("view", filter.view);
  if (filter.folderId) next.set("folder", filter.folderId);
  if (filter.sort !== "updated") next.set("sort", filter.sort);
  const search = next.toString();
  return search ? `/?${search}` : "/";
}

export function EmptyState({ filter, hasBoards, onCreate }: EmptyStateProps) {
  const t = useT();
  const copy = t.empty;

  // Antes que la papelera: buscar en ella sin resultados no significa que esté vacía.
  if (filter.query.trim() || filter.tagIds.length) {
    return (
      <Frame icon={<SearchX {...iconProps} />} title={copy.noMatches}>
        <Button asChild variant="outline" size="sm">
          <Link to={withoutFiltersHref(filter)}>{copy.clearFilters}</Link>
        </Button>
      </Frame>
    );
  }
  if (filter.view === "trash") {
    return (
      <Frame icon={<Trash2 {...iconProps} />} title={copy.trash}>
        <p className="text-body-sm text-fg-muted">{copy.trashDetail}</p>
      </Frame>
    );
  }
  if (!hasBoards) {
    return (
      <Frame icon={<PenLine {...iconProps} />} title={copy.first}>
        <p className="text-body-sm text-fg-muted">{copy.firstDetail}</p>
        <Button onClick={onCreate}>{t.dashboard.newBoard}</Button>
      </Frame>
    );
  }
  if (filter.view === "favorites") {
    return (
      <Frame icon={<Star {...iconProps} />} title={copy.favorites}>
        <p className="text-body-sm text-fg-muted">{copy.favoritesDetail}</p>
      </Frame>
    );
  }
  if (filter.view === "recent") {
    return <Frame icon={<PenLine {...iconProps} />} title={copy.recent} />;
  }
  return (
    <Frame icon={<FolderOpen {...iconProps} />} title={copy.folder}>
      <Button size="sm" onClick={onCreate}>
        {copy.newHere}
      </Button>
    </Frame>
  );
}
