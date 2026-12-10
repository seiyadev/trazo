import * as React from "react";
import { Dialog as SheetPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";

import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { containKeyboard, ModalLayer } from "@/components/ui/layer";
import { useT } from "@/i18n";

// Radix no tiene Sheet: es un Dialog con el contenido anclado a un borde.

function Sheet(props: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger(props: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetPortal(props: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetClose(props: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetOverlay({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-(--z-overlay) bg-bg-default/70 backdrop-blur-sm data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out",
        className,
      )}
      {...props}
    />
  );
}

const sheetContentVariants = cva(
  "fixed z-(--z-modal) flex flex-col overflow-hidden bg-bg-elevated text-fg-default shadow-lg outline-hidden",
  {
    variants: {
      side: {
        /** Sheet inferior para móvil. */
        bottom:
          "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-card border-t border-border-default pb-[env(safe-area-inset-bottom)] data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out",
        /** Panel lateral (tablet / escritorio). Entra deslizándose con @starting-style y sale con fundido. */
        right:
          "inset-y-0 right-0 h-dvh w-full max-w-md border-l border-border-default pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-[translate] duration-(--dur-slow) ease-out starting:translate-x-full data-[state=closed]:animate-fade-out",
        /** Drawer de navegación (panel de tableros bajo `lg`). Espejo de `right`. */
        left: "inset-y-0 left-0 h-dvh w-[min(20rem,85vw)] border-r border-border-default pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] transition-[translate] duration-(--dur-slow) ease-out starting:-translate-x-full data-[state=closed]:animate-fade-out",
        /** Sheet a pantalla completa (detalle de tarjeta bajo `md`). */
        full: "inset-0 h-dvh pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out",
      },
    },
    defaultVariants: { side: "bottom" },
  },
);

type SheetContentProps = React.ComponentProps<typeof SheetPrimitive.Content> &
  VariantProps<typeof sheetContentVariants> & {
    /** Muestra el botón X de cierre arriba a la derecha (sigue visible mientras el cuerpo se desplaza). */
    showClose?: boolean;
    /** Clases del marco posicionado (conserva el padding de safe-area); `className` da estilo al cuerpo con scroll. */
    contentClassName?: string;
  };

function SheetContent({
  className,
  contentClassName,
  children,
  side,
  showClose = true,
  onKeyDown,
  ...props
}: SheetContentProps) {
  const t = useT();
  const resolvedSide = side ?? "bottom";

  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        data-side={resolvedSide}
        className={cn(sheetContentVariants({ side: resolvedSide }), contentClassName)}
        onKeyDown={containKeyboard(onKeyDown)}
        {...props}
      >
        <ModalLayer>
          {resolvedSide === "bottom" ? (
            <div
              aria-hidden
              data-slot="sheet-handle"
              className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border-strong"
            />
          ) : null}
          <div
            data-slot="sheet-body"
            className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain", className)}
          >
            {children}
          </div>
          {showClose ? (
            <SheetPrimitive.Close asChild>
              <Button
                data-slot="sheet-close"
                variant="ghost"
                size="icon-sm"
                aria-label={t.common.close}
                className={cn(
                  "absolute right-3 bg-bg-elevated",
                  resolvedSide === "bottom" ? "top-3" : "top-[calc(env(safe-area-inset-top)+12px)]",
                )}
              >
                <X size={16} strokeWidth={1.75} />
              </Button>
            </SheetPrimitive.Close>
          ) : null}
        </ModalLayer>
      </SheetPrimitive.Content>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4 pr-12", className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col-reverse gap-2 p-4 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-display text-heading text-fg-default", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-body-sm text-fg-muted", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetPortal,
  SheetClose,
  SheetOverlay,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  sheetContentVariants,
};
