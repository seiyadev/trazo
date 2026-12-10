import * as React from "react";

import { cn } from "@/lib/cn";

/** Enlace "saltar al contenido": invisible hasta recibir foco con teclado (WCAG 2.4.1). */
function SkipLink({ className, ...props }: React.ComponentProps<"a">) {
  return (
    <a
      data-slot="skip-link"
      className={cn(
        "sr-only rounded-control bg-accent px-5 py-2.5 font-mono text-control text-accent-fg",
        "focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-(--z-toast)",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
        className,
      )}
      {...props}
    />
  );
}

export { SkipLink };
