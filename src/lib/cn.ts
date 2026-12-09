import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Tamaños de fuente y easing personalizados de DESIGN.md. Sin esto, tailwind-merge
// lee `text-mono-sm` como un color y descarta `text-fg-muted` junto a él.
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
