import { Switch as SwitchPrimitive } from "radix-ui";
import type * as React from "react";

import { cn } from "@/lib/cn";

/** Copiado de Rinlua (seiyadev-tasks). En pantallas táctiles, `after` amplía el área a 44 px. */
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border border-border-control bg-surface-3",
        "pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5",
        "transition-colors duration-(--dur-fast) ease-out data-[state=checked]:border-accent data-[state=checked]:bg-accent",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block size-4.5 rounded-full bg-fg-muted shadow-sm",
          "transition-[translate,background-color] duration-(--dur-fast) ease-spring",
          "data-[state=checked]:translate-x-4.5 data-[state=checked]:bg-accent-fg data-[state=unchecked]:translate-x-0.5",
          "rtl:data-[state=checked]:-translate-x-4.5 rtl:data-[state=unchecked]:-translate-x-0.5",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
