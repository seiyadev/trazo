import * as React from "react";

import { cn } from "@/lib/cn";

/** Aspecto compartido de los campos de texto de una línea (DESIGN.md "Input"): píldora de marca. */
const fieldClass = [
  "w-full min-w-0 rounded-control border border-border-control bg-bg-sunken px-4 text-body text-fg-default",
  "placeholder:text-fg-faint transition-colors duration-(--dur-fast) ease-out",
  // El cambio de borde solo da ~1:1 en light: el outline es el indicador de foco real (WCAG 2.4.7).
  "outline-hidden focus-visible:border-accent-bright focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
  "aria-invalid:border-error",
  "disabled:cursor-not-allowed disabled:opacity-40",
].join(" ");

function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(
        fieldClass,
        "h-11",
        "file:mr-3 file:border-0 file:bg-transparent file:font-mono file:text-mono file:text-fg-default",
        className,
      )}
      {...props}
    />
  );
}

export { Input, fieldClass };
