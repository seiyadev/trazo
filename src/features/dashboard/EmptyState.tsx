import { FolderOpen, PenLine, SearchX, Star, Trash2 } from "lucide-react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import type { BoardFilter } from "@/features/dashboard/board-query";

interface EmptyStateProps {
  filter: BoardFilter;
  hasBoards: boolean;
  onCreate: () => void;
}

function Frame({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-sm place-items-center gap-3 py-16 text-center" data-testid="empty-state">
      <div className="grid size-12 place-items-center rounded-xl bg-surface-2 text-fg-subtle">{icon}</div>
      <p className="font-display text-heading-sm text-fg-default">{title}</p>
      {children}
    </div>
  );
}

const iconProps = { size: 20, strokeWidth: 1.75, "aria-hidden": true } as const;

export function EmptyState({ filter, hasBoards, onCreate }: EmptyStateProps) {
  if (filter.view === "trash") {
    return (
      <Frame icon={<Trash2 {...iconProps} />} title="La papelera está vacía">
        <p className="text-body-sm text-fg-muted">Los tableros borrados se quedan aquí 30 días.</p>
      </Frame>
    );
  }
  if (filter.query.trim() || filter.tagIds.length) {
    return (
      <Frame icon={<SearchX {...iconProps} />} title="Ningún tablero coincide">
        <Button asChild variant="outline" size="sm">
          <Link to={filter.folderId ? `/?folder=${filter.folderId}` : "/"}>Limpiar filtros</Link>
        </Button>
      </Frame>
    );
  }
  if (!hasBoards) {
    return (
      <Frame icon={<PenLine {...iconProps} />} title="Crea tu primer tablero">
        <p className="text-body-sm text-fg-muted">
          Se guarda solo, en este navegador. También puedes importar archivos .excalidraw.
        </p>
        <Button onClick={onCreate}>Nuevo tablero</Button>
      </Frame>
    );
  }
  if (filter.view === "favorites") {
    return (
      <Frame icon={<Star {...iconProps} />} title="Sin favoritos">
        <p className="text-body-sm text-fg-muted">Marca un tablero con la estrella para tenerlo a mano.</p>
      </Frame>
    );
  }
  if (filter.view === "recent") {
    return <Frame icon={<PenLine {...iconProps} />} title="Aún no has abierto ningún tablero" />;
  }
  return (
    <Frame icon={<FolderOpen {...iconProps} />} title="Esta carpeta está vacía">
      <Button size="sm" onClick={onCreate}>
        Nuevo tablero aquí
      </Button>
    </Frame>
  );
}
