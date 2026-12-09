import * as React from "react";
import { Toggle as TogglePrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/cn";

const toggleVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md font-mono text-mono text-fg-muted",
    "transition-[color,background-color,border-color,scale] duration-(--dur-fast) ease-out hover:bg-surface-3 hover:text-fg-default active:scale-[0.97]",
    // El subrayado es la señal que no depende del color: el tinte de acento solo da ~1.1:1 contra la superficie.
    "data-[state=on]:bg-accent-bg data-[state=on]:text-accent-strong data-[state=on]:shadow-[inset_0_-2px_0_var(--color-accent-bright)]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
    "disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-border-strong bg-transparent data-[state=on]:border-accent-bright",
      },
      size: {
        sm: "h-8 min-w-8 px-2",
        md: "h-9 min-w-9 px-2.5",
        lg: "h-10 min-w-10 px-3",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  },
);

function Toggle({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
