import { cn } from "@/lib/cn";

/** Isla de Excalidraw: mismo fondo y sombra que su barra de herramientas. */
export const island = "h-9 rounded-lg bg-(--island-bg-color) shadow-(--shadow-island)";

export const islandButton = cn(
  island,
  "relative cursor-pointer text-fg-default transition-colors duration-(--dur-fast) hover:text-accent-bright",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
  // 36px visibles + área táctil de 44px.
  "pointer-coarse:after:absolute pointer-coarse:after:-inset-1",
);
