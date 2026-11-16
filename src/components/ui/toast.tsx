import * as React from "react";
import { Toast as ToastPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from "lucide-react";
import { create } from "zustand";

import { cn } from "@/lib/cn";
import { buttonVariants } from "@/components/ui/button";

const DEFAULT_DURATION = 5000;
/** Errors and warnings stay longer: they often need a second read or a retry. */
const LONG_DURATION = 10000;
/** Older toasts are dropped once this many are queued. */
const TOAST_LIMIT = 3;
/** Time left for the exit animation before a dismissed toast leaves the store. */
const REMOVE_DELAY = 1000;

/* -------------------------------------------------------------------------- */
/* Styled Radix parts                                                         */
/* -------------------------------------------------------------------------- */

function ToastProvider({
  swipeDirection = "right",
  duration = DEFAULT_DURATION,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Provider>) {
  return (
    <ToastPrimitive.Provider
      data-slot="toast-provider"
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
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      // Keeps toasts exposed while a modal dialog hides the rest of the page:
      // aria-hidden's hideOthers() skips [aria-live] nodes. "off": Radix announces toasts itself.
      aria-live="off"
      className={cn(
        // Bottom-center on mobile, bottom-right from md.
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
    "group pointer-events-auto relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-lg border p-4 pr-11 shadow-md",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
    "data-[state=open]:animate-pop-in data-[state=closed]:animate-fade-out",
    "data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x) data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-[translate] data-[swipe=cancel]:duration-(--dur-base) data-[swipe=cancel]:ease-spring",
    "data-[swipe=end]:translate-x-(--radix-toast-swipe-end-x) data-[swipe=end]:animate-fade-out",
  ],
  {
    variants: {
      variant: {
        /** Neutral, reversible changes (archived, moved). */
        default: "border-border-default bg-bg-elevated text-fg-default",
        /** Something was created or came back (restored, completed). */
        success: "border-border-default bg-bg-elevated text-fg-default",
        /** Background information (reminders). */
        info: "border-border-default bg-bg-elevated text-fg-default",
        /** Needs attention but nothing failed (read-only, session expired). */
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

function ToastClose({
  className,
  "aria-label": ariaLabel = "Cerrar",
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Close>) {
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label={ariaLabel}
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
/* Imperative API                                                             */
/* -------------------------------------------------------------------------- */

type ToastVariant = NonNullable<VariantProps<typeof toastVariants>["variant"]>;

/** The icon is the non-color cue for the variant (default has none). */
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
  /** One action button (e.g. "Undo"). Clicking it also closes the toast. */
  action?: {
    label: string;
    onClick: () => void;
    /** For screen readers: the lasting way to do this after the toast is gone. */
    altText?: string;
  };
  /** Milliseconds before auto-dismiss. Default 5000 (10000 for errors and warnings). */
  duration?: number;
};

type ToastRecord = ToastOptions & { id: string; open: boolean };

// Client-only UI state: a module-level store is fine here.
const useToastStore = create<{ toasts: ToastRecord[] }>(() => ({ toasts: [] }));

let toastCount = 0;
const removeTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Show a toast. Requires `<Toaster />` to be mounted. Returns the toast id. */
function toast(options: ToastOptions): string {
  toastCount += 1;
  const id = `toast-${toastCount}`;
  useToastStore.setState((state) => ({
    toasts: [...state.toasts, { ...options, id, open: true }].slice(-TOAST_LIMIT),
  }));
  return id;
}

/** Close a toast (plays the exit animation, then removes it). */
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

/** Mount once (client side). Renders the provider, the viewport and queued toasts. */
function Toaster() {
  const toasts = useToastStore((state) => state.toasts);

  return (
    <ToastProvider>
      {toasts.map(({ id, title, description, variant, action, duration, open }) => {
        const icon = variant ? VARIANT_ICONS[variant] : undefined;
        return (
          <Toast
            key={id}
            variant={variant}
            open={open}
            duration={duration ?? (variant === "error" || variant === "warning" ? LONG_DURATION : DEFAULT_DURATION)}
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
