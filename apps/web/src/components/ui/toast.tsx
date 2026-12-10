import * as React from "react";
import { Toast as ToastPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from "lucide-react";
import { create } from "zustand";

import { cn } from "@/lib/cn";
import { buttonVariants } from "@/components/ui/button";
import { useT } from "@/i18n";

const DEFAULT_DURATION = 5000;
/** Errores, avisos y toasts con acción permanecen más: requieren una segunda lectura o un clic (WCAG 2.2.1). */
const LONG_DURATION = 10000;
/** Los toasts más antiguos se descartan al acumularse esta cantidad. */
const TOAST_LIMIT = 3;
/** Tiempo para la animación de salida antes de que un toast cerrado salga del store. */
const REMOVE_DELAY = 1000;

/* -------------------------------------------------------------------------- */
/* Partes de Radix con estilos                                                */
/* -------------------------------------------------------------------------- */

function ToastProvider({
  swipeDirection = "right",
  duration = DEFAULT_DURATION,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Provider>) {
  const t = useT();

  return (
    <ToastPrimitive.Provider
      data-slot="toast-provider"
      // Radix antepone esta etiqueta a cada anuncio; su valor por defecto está en inglés.
      label={t.toast.notification}
      swipeDirection={swipeDirection}
      duration={duration}
      {...props}
    />
  );
}

function ToastViewport({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Viewport>) {
  const t = useT();

  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      label={t.toast.region}
      // Mantiene los toasts expuestos mientras un diálogo modal oculta el resto de la página:
      // hideOthers() de aria-hidden omite los nodos [aria-live]. "off": Radix anuncia los toasts por sí mismo.
      aria-live="off"
      className={cn(
        // Abajo al centro en móvil, abajo a la derecha desde md.
        "fixed bottom-0 left-1/2 z-(--z-toast) m-0 flex max-h-dvh w-full max-w-[420px] -translate-x-1/2 list-none flex-col gap-2 p-4 pb-[max(16px,env(safe-area-inset-bottom))]",
        "md:right-0 md:left-auto md:translate-x-0",
        className,
      )}
      {...props}
    />
  );
}

const toastVariants = cva(
  [
    "group pointer-events-auto relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-2xl border p-4 pr-11 shadow-md",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
    "data-[state=open]:animate-pop-in data-[state=closed]:animate-fade-out",
    "data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x) data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-[translate] data-[swipe=cancel]:duration-(--dur-base) data-[swipe=cancel]:ease-spring",
    "data-[swipe=end]:translate-x-(--radix-toast-swipe-end-x) data-[swipe=end]:animate-fade-out",
  ],
  {
    variants: {
      variant: {
        /** Cambios neutros y reversibles (archivado, movido). */
        default: "border-border-default bg-bg-elevated text-fg-default",
        /** Algo se creó o volvió (restaurado, completado). */
        success: "border-border-default bg-bg-elevated text-fg-default",
        /** Información de fondo (recordatorios). */
        info: "border-border-default bg-bg-elevated text-fg-default",
        /** Requiere atención, pero nada falló (solo lectura, sesión expirada). */
        warning: "border-transparent bg-warning-bg text-fg-default",
        error: "border-transparent bg-error-bg text-fg-default",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Toast({
  className,
  variant,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Root> & VariantProps<typeof toastVariants>) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      data-variant={variant ?? "default"}
      className={cn(toastVariants({ variant }), className)}
      {...props}
    />
  );
}

function ToastTitle({ className, ...props }: React.ComponentProps<typeof ToastPrimitive.Title>) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      className={cn(
        "text-body-sm font-medium break-words text-fg-default group-data-[variant=error]:text-error",
        className,
      )}
      {...props}
    />
  );
}

function ToastDescription({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Description>) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      className={cn("text-body-sm text-fg-muted", className)}
      {...props}
    />
  );
}

function ToastAction({ className, ...props }: React.ComponentProps<typeof ToastPrimitive.Action>) {
  return (
    <ToastPrimitive.Action
      data-slot="toast-action"
      className={cn(buttonVariants({ variant: "outline", size: "sm" }), className)}
      {...props}
    />
  );
}

function ToastClose({ className, "aria-label": ariaLabel, ...props }: React.ComponentProps<typeof ToastPrimitive.Close>) {
  const t = useT();

  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label={ariaLabel ?? t.common.close}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-sm" }),
        "absolute top-2 right-2",
        className,
      )}
      {...props}
    >
      <X size={16} strokeWidth={1.75} />
    </ToastPrimitive.Close>
  );
}

/* -------------------------------------------------------------------------- */
/* API imperativa                                                             */
/* -------------------------------------------------------------------------- */

type ToastVariant = NonNullable<VariantProps<typeof toastVariants>["variant"]>;

/** El ícono es la señal no cromática de la variante (default no tiene). */
const VARIANT_ICONS: Partial<Record<ToastVariant, { Icon: LucideIcon; className: string }>> = {
  success: { Icon: CheckCircle2, className: "text-success" },
  info: { Icon: Info, className: "text-info" },
  warning: { Icon: AlertTriangle, className: "text-warning" },
  error: { Icon: XCircle, className: "text-error" },
};

type ToastOptions = {
  title: React.ReactNode;
  description?: React.ReactNode;
  variant?: ToastVariant;
  /** Un botón de acción (p. ej. "Deshacer"). Al hacer clic también cierra el toast. */
  action?: {
    label: string;
    onClick: () => void;
    /** Para lectores de pantalla: la forma permanente de hacerlo cuando el toast ya no esté. */
    altText?: string;
  };
  /** Milisegundos antes del cierre automático. Por defecto 5000 (10000 para errores, avisos y toasts con acción). */
  duration?: number;
  /**
   * Escape no lo cierra. Para avisos que no vuelven a aparecer (una versión nueva): Escape es muy
   * común en el editor y, sin esto, descartaría el toast sin que el usuario lo haya leído.
   */
  persistent?: boolean;
};

type ToastRecord = ToastOptions & { id: string; open: boolean };

// Estado de UI solo en el cliente: un store a nivel de módulo es suficiente aquí.
const useToastStore = create<{ toasts: ToastRecord[] }>(() => ({ toasts: [] }));

let toastCount = 0;
const removeTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Muestra un toast. Requiere que `<Toaster />` esté montado. Devuelve el id del toast. */
function toast(options: ToastOptions): string {
  toastCount += 1;
  const id = `toast-${toastCount}`;
  useToastStore.setState((state) => ({
    toasts: [...state.toasts, { ...options, id, open: true }].slice(-TOAST_LIMIT),
  }));
  return id;
}

/** Cierra un toast (reproduce la animación de salida y luego lo elimina). */
function dismissToast(id: string) {
  useToastStore.setState((state) => ({
    toasts: state.toasts.map((item) => (item.id === id ? { ...item, open: false } : item)),
  }));
  if (removeTimers.has(id)) return;
  removeTimers.set(
    id,
    setTimeout(() => {
      removeTimers.delete(id);
      useToastStore.setState((state) => ({
        toasts: state.toasts.filter((item) => item.id !== id),
      }));
    }, REMOVE_DELAY),
  );
}

/** Montar una sola vez (lado cliente). Renderiza el provider, el viewport y los toasts en cola. */
function Toaster() {
  const toasts = useToastStore((state) => state.toasts);

  return (
    <ToastProvider>
      {toasts.map(({ id, title, description, variant, action, duration, open, persistent }) => {
        const icon = variant ? VARIANT_ICONS[variant] : undefined;
        const urgent = variant === "error" || variant === "warning";
        return (
          <Toast
            key={id}
            variant={variant}
            open={open}
            // Solo lo urgente interrumpe al lector de pantalla; las confirmaciones esperan su turno.
            type={urgent || action ? "foreground" : "background"}
            duration={duration ?? (urgent || action ? LONG_DURATION : DEFAULT_DURATION)}
            onEscapeKeyDown={persistent ? (event) => event.preventDefault() : undefined}
            onOpenChange={(next) => {
              if (!next) dismissToast(id);
            }}
          >
            {icon ? (
              <icon.Icon
                data-slot="toast-icon"
                size={18}
                strokeWidth={1.75}
                aria-hidden
                className={cn("shrink-0 self-start", icon.className)}
              />
            ) : null}
            <div data-slot="toast-body" className="mr-auto grid min-w-0 gap-1">
              <ToastTitle>{title}</ToastTitle>
              {description ? <ToastDescription>{description}</ToastDescription> : null}
            </div>
            {action ? (
              <ToastAction altText={action.altText ?? action.label} onClick={action.onClick}>
                {action.label}
              </ToastAction>
            ) : null}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport />
    </ToastProvider>
  );
}

export {
  ToastProvider,
  ToastViewport,
  Toast,
  ToastTitle,
  ToastDescription,
  ToastAction,
  ToastClose,
  Toaster,
  toast,
  dismissToast,
  toastVariants,
  type ToastOptions,
};
