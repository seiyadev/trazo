import { cva } from "class-variance-authority";

/**
 * Clases compartidas para DropdownMenu, ContextMenu y Menubar (DESIGN.md
 * "Popover / Menu"). Cada wrapper agrega su propio z-index y transform-origin.
 */

export const menuContentClass =
  "flex min-w-44 flex-col gap-0.5 overflow-x-hidden overflow-y-auto rounded-2xl border border-border-default bg-bg-elevated p-1.5 text-fg-muted shadow-md outline-hidden data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out";

export const menuGroupClass = "flex flex-col gap-0.5";

// Los ítems viven en una lista con roving focus: el fondo resaltado es el indicador
// de foco (el outline quedaría recortado por el overflow del menú).
export const menuItemVariants = cva(
  "relative flex cursor-default select-none items-center gap-2 rounded-xl px-2.5 py-1.5 text-body-sm pointer-coarse:min-h-11 outline-hidden transition-colors duration-(--dur-fast) ease-out data-[disabled]:pointer-events-none data-[disabled]:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "text-fg-muted data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg-default data-[highlighted]:outline-2 data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-accent-bright [&_svg]:text-fg-subtle data-[highlighted]:[&_svg]:text-fg-default",
        danger:
          "text-error data-[highlighted]:bg-error-bg data-[highlighted]:text-error data-[highlighted]:outline-2 data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-error [&_svg]:text-error",
      },
      inset: {
        true: "pl-8",
        false: "",
      },
    },
    defaultVariants: { variant: "default", inset: false },
  },
);

export const menuSubTriggerClass =
  "data-[state=open]:bg-surface-2 data-[state=open]:text-fg-default";

export const menuCheckableItemClass =
  "relative flex cursor-default select-none items-center gap-2 rounded-xl py-1.5 pr-2.5 pl-8 text-body-sm pointer-coarse:min-h-11 text-fg-muted outline-hidden transition-colors duration-(--dur-fast) ease-out data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg-default data-[highlighted]:outline-2 data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-accent-bright data-[state=checked]:text-accent-strong data-[disabled]:pointer-events-none data-[disabled]:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0";

export const menuItemIndicatorClass =
  "pointer-events-none absolute left-2 flex size-4 items-center justify-center";

export const menuRadioDotClass = "size-2 rounded-full bg-current";

export const menuLabelClass =
  "px-2 py-1.5 font-mono text-label text-fg-subtle uppercase data-[inset]:pl-8";

export const menuSeparatorClass = "-mx-1.5 my-1 h-px bg-border-default";

export const menuShortcutClass = "ml-auto font-mono text-label text-fg-subtle";
