import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Escala tipográfica y easing propios de DESIGN.md. Sin esto, tailwind-merge
// lee `text-label` como un color y descarta `text-fg-muted` junto a él.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["heading-lg", "heading", "body", "body-sm", "caption", "mono", "mono-md", "control", "label"],
      ease: ["spring"],
      radius: ["card", "control", "media"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
