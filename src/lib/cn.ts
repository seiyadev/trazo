import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Custom font sizes and easing from DESIGN.md. Without this, tailwind-merge
// reads `text-mono-sm` as a color and drops `text-fg-muted` next to it.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["heading", "heading-sm", "body", "body-sm", "mono", "mono-sm", "wordmark"],
      ease: ["spring"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
