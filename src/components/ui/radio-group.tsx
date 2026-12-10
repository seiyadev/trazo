import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { cn } from "@/lib/cn";

function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root data-slot="radio-group" className={cn("grid gap-2", className)} {...props} />;
}

/**
 * Opción de radio. Sin `children` dibuja el círculo estándar; con `children` (p. ej. una muestra de
 * color) solo aporta el comportamiento de Radix: foco itinerante con flechas y un único tab stop.
 */
function RadioGroupItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "relative grid shrink-0 cursor-pointer place-items-center outline-hidden",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
        "disabled:cursor-not-allowed disabled:opacity-40",
        // Área táctil ≥ 44px sin alterar el layout (DESIGN.md, iPad HIG).
        "pointer-coarse:after:absolute pointer-coarse:after:-inset-2",
        children === undefined &&
          "size-5 rounded-full border border-border-control bg-bg-sunken data-[state=checked]:border-accent data-[state=checked]:bg-accent",
        className,
      )}
      {...props}
    >
      {children ?? (
        <RadioGroupPrimitive.Indicator data-slot="radio-group-indicator" className="size-2 rounded-full bg-accent-fg" />
      )}
    </RadioGroupPrimitive.Item>
  );
}

const RadioGroupIndicator = RadioGroupPrimitive.Indicator;

export { RadioGroup, RadioGroupItem, RadioGroupIndicator };
