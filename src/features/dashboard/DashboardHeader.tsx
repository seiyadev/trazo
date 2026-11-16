import { ArrowUpDown, Menu, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { useSearchParams } from "react-router";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fieldClass } from "@/components/ui/input";
import { parseFilter, SORT_KEYS, SORT_LABELS, type SortKey } from "@/features/dashboard/board-query";
import { openDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { cn } from "@/lib/cn";

interface DashboardHeaderProps {
  title: string;
  trashCount: number;
  onOpenSidebar: () => void;
  onCreate: () => void;
  onImport: () => void;
}

export function DashboardHeader({ title, trashCount, onOpenSidebar, onCreate, onImport }: DashboardHeaderProps) {
  const [params, setParams] = useSearchParams();
  const filter = parseFilter(params);
  const inTrash = filter.view === "trash";

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-border-default px-4 py-3 md:px-6">
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menú" onClick={onOpenSidebar}>
        <Menu size={20} strokeWidth={1.75} aria-hidden />
      </Button>
      <h1 className="min-w-0 flex-1 truncate font-display text-heading text-fg-default">{title}</h1>

      <div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
        <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
          <span className="sr-only">Buscar tableros</span>
          <Search
            size={16}
            strokeWidth={1.75}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-subtle"
            aria-hidden
          />
          <input
            type="search"
            placeholder="Buscar en títulos y contenido"
            value={filter.query}
            onChange={(event) => update("q", event.target.value || null)}
            className={cn(fieldClass, "h-10 pr-9 pl-9 text-body-sm [&::-webkit-search-cancel-button]:hidden")}
          />
          {filter.query ? (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              onClick={() => update("q", null)}
              className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-sm text-fg-subtle hover:text-fg-default pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
        </label>

        {inTrash ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={`Ordenar: ${SORT_LABELS[filter.sort]}`}>
                <ArrowUpDown size={16} strokeWidth={1.75} aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup
                value={filter.sort}
                onValueChange={(value) => update("sort", value === "updated" ? null : (value as SortKey))}
              >
                {SORT_KEYS.map((key) => (
                  <DropdownMenuRadioItem key={key} value={key}>
                    {SORT_LABELS[key]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {inTrash ? (
        <Button
          variant="outline"
          disabled={trashCount === 0}
          onClick={() => openDashboardDialog({ kind: "empty-trash", count: trashCount })}
        >
          <Trash2 size={16} strokeWidth={1.75} aria-hidden />
          Vaciar papelera
        </Button>
      ) : (
        <>
          <Button variant="outline" onClick={onImport} aria-label="Importar archivos">
            <Upload size={16} strokeWidth={1.75} aria-hidden />
            <span className="max-sm:sr-only">Importar</span>
          </Button>
          <Button onClick={onCreate} className="max-sm:px-3">
            <Plus size={16} strokeWidth={1.75} aria-hidden />
            <span className="max-sm:sr-only">Nuevo tablero</span>
          </Button>
        </>
      )}
    </header>
  );
}
