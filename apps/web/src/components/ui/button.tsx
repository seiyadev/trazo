import * as React from "react";
import { Slot as SlotPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/cn";

const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-mono text-control",
    "transition-[color,background-color,border-color,opacity,scale] duration-(--dur-fast) ease-out active:scale-[0.97]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
    "disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-fg hover:bg-accent-hover",
        outline:
          "border-2 border-border-strong bg-transparent text-fg-default hover:bg-surface-3 active:bg-surface-2",
        ghost:
          "bg-transparent text-fg-muted hover:bg-surface-3 hover:text-fg-default active:bg-surface-2",
        danger: "bg-error text-bg-default hover:opacity-90",
      },
      size: {
        // Las pantallas táctiles obtienen un área de toque ≥ 44px (DESIGN.md, iPad HIG) sin alterar el layout.
        sm: "h-8 px-3.5 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0",
        md: "h-10 px-5 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-0.5 pointer-coarse:after:inset-x-0",
        icon: "size-9 pointer-coarse:after:absolute pointer-coarse:after:-inset-1",
        "icon-sm": "size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Renderiza el elemento hijo (p. ej. un `Link`) con estilos de botón en lugar de un `<button>`. */
    asChild?: boolean;
  };

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? SlotPrimitive.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant ?? "primary"}
      data-size={size ?? "md"}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants, type ButtonProps };
