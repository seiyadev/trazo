import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";

import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { containKeyboard, ModalLayer } from "@/components/ui/layer";
import { useT } from "@/i18n";

function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger(props: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal(props: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-(--z-overlay) bg-bg-default/70 backdrop-blur-sm data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out",
        className,
      )}
      {...props}
    />
  );
}

const dialogContentVariants = cva(
  "fixed top-1/2 left-1/2 z-(--z-modal) flex max-h-[calc(100dvh-32px)] w-full -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border-default bg-bg-elevated text-fg-default shadow-lg md:rounded-card outline-hidden data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
  {
    variants: {
      size: {
        /** Detalle de tarjeta. */
        md: "max-w-[min(720px,calc(100vw-32px))]",
        /** Confirmaciones. */
        sm: "max-w-[min(440px,calc(100vw-32px))]",
      },
    },
    defaultVariants: { size: "md" },
  },
);

type DialogContentProps = React.ComponentProps<typeof DialogPrimitive.Content> &
  VariantProps<typeof dialogContentVariants> & {
    /** Muestra el botón X de cierre arriba a la derecha (sigue visible mientras el cuerpo se desplaza). */
    showClose?: boolean;
    /** Clases del marco posicionado; `className` da estilo al cuerpo con scroll. */
    contentClassName?: string;
  };

function DialogContent({
  className,
  contentClassName,
  children,
  size,
  showClose = true,
  onKeyDown,
  ...props
}: DialogContentProps) {
  const t = useT();

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(dialogContentVariants({ size }), contentClassName)}
        onKeyDown={containKeyboard(onKeyDown)}
        {...props}
      >
        <ModalLayer>
          <div
            data-slot="dialog-body"
            className={cn("grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-6 md:p-8", className)}
          >
            {children}
          </div>
          {showClose ? (
            <DialogPrimitive.Close asChild>
              <Button
                data-slot="dialog-close"
                variant="ghost"
                size="icon-sm"
                aria-label={t.common.close}
                className="absolute top-4 right-4 bg-bg-elevated md:top-5 md:right-5"
              >
                <X size={16} strokeWidth={1.75} />
              </Button>
            </DialogPrimitive.Close>
          ) : null}
        </ModalLayer>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5 pr-8", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-display text-heading text-fg-default", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-body-sm text-fg-muted", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  dialogContentVariants,
};
