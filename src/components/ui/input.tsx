import * as React from "react";

import { cn } from "@/lib/cn";

/** Aspecto compartido de campo para Input, Textarea y otros controles de texto (DESIGN.md "Input / Textarea"). */
const fieldClass = [
  "w-full min-w-0 rounded-md border border-border-control bg-bg-sunken px-3 text-body text-fg-default",
  "placeholder:text-fg-faint outline-hidden transition-colors duration-(--dur-fast) ease-out",
  "focus:border-accent-bright aria-invalid:border-error",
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
