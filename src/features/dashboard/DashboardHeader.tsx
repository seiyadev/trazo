import { ArrowUpDown, Menu, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, type RefObject } from "react";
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
import { SheetTrigger } from "@/components/ui/sheet";
import { parseFilter, SORT_KEYS, type SortKey } from "@/features/dashboard/board-query";
import { openDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { useDebouncedValue } from "@/features/dashboard/use-debounced-value";
import { useT } from "@/i18n";
import { cn } from "@/lib/cn";

/** Espera antes de anunciar el número de resultados: sin ella, el lector leería uno por tecla. */
const RESULTS_ANNOUNCE_DELAY_MS = 600;
const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

interface DashboardHeaderProps {
  title: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  trashCount: number;
  /** Tableros visibles con los filtros actuales; `null` mientras cargan. */
  resultCount: number | null;
  importing: boolean;
  onCreate: () => void;
  onImport: () => void;
}

function isTextEntry(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/** "/" lleva a la búsqueda (convención de GitHub, YouTube…), salvo mientras se escribe en otro campo. */
function useSlashToFocus(input: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || isTextEntry(event.target)) return;
      if (document.querySelector("[role=dialog], [role=alertdialog], [role=menu]")) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [input]);
}

export function DashboardHeader({
  title,
  titleRef,
  trashCount,
  resultCount,
  importing,
  onCreate,
  onImport,
}: DashboardHeaderProps) {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const filter = parseFilter(params);
  const inTrash = filter.view === "trash";
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  useSlashToFocus(searchInput);

  const announced = useDebouncedValue(filter.query && resultCount !== null ? resultCount : null, RESULTS_ANNOUNCE_DELAY_MS);
  const sortLabels: Record<SortKey, string> = t.dashboard.sort;

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-border-default px-4 py-3 md:px-6">
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t.dashboard.openMenu}>
          <Menu size={20} strokeWidth={1.75} aria-hidden />
        </Button>
      </SheetTrigger>
      <h1
        ref={titleRef}
        tabIndex={-1}
        className="min-w-0 flex-1 truncate font-display text-heading-lg text-fg-default outline-hidden"
      >
        {title}
      </h1>

      <div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
        <search className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
          <label htmlFor={searchId} className="sr-only">
            {t.dashboard.search.label}
          </label>
          <Search
            size={16}
            strokeWidth={1.75}
            className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden
          />
          <input
            ref={searchInput}
            id={searchId}
            type="search"
            enterKeyHint="search"
            aria-keyshortcuts="/"
            placeholder={t.dashboard.search.placeholder}
            value={filter.query}
            onChange={(event) => update("q", event.target.value || null)}
            // 16px: Safari en iOS hace zoom al enfocar un campo con texto más pequeño.
            className={cn(fieldClass, "h-11 pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden")}
          />
          {filter.query ? (
            <button
              type="button"
              aria-label={t.dashboard.search.clear}
              onClick={() => {
                update("q", null);
                searchInput.current?.focus();
              }}
              className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-fg-muted hover:bg-surface-3 hover:text-fg-default focus-visible:outline-2 focus-visible:outline-accent-bright pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
          <p role="status" className="sr-only">
            {announced === null ? "" : t.dashboard.search.results(announced)}
          </p>
        </search>

        {inTrash ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={t.dashboard.sort.label(sortLabels[filter.sort])}>
                <ArrowUpDown {...ICON} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup
                value={filter.sort}
                onValueChange={(value) => update("sort", value === "updated" ? null : (value as SortKey))}
              >
                {SORT_KEYS.map((key) => (
                  <DropdownMenuRadioItem key={key} value={key}>
                    {sortLabels[key]}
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
          className="max-sm:px-3"
          onClick={() => openDashboardDialog({ kind: "empty-trash", count: trashCount })}
        >
          <Trash2 {...ICON} />
          <span className="max-sm:sr-only">{t.dashboard.emptyTrash}</span>
        </Button>
      ) : (
        <>
          <Button
            variant="outline"
            className="max-sm:px-3"
            aria-disabled={importing || undefined}
            onClick={importing ? undefined : onImport}
          >
            <Upload {...ICON} />
            <span className="max-sm:sr-only">{importing ? t.dashboard.importing : t.dashboard.importFiles}</span>
          </Button>
          <Button onClick={onCreate} className="max-sm:px-3">
            <Plus {...ICON} />
            <span className="max-sm:sr-only">{t.dashboard.newBoard}</span>
          </Button>
        </>
      )}
    </header>
  );
}
