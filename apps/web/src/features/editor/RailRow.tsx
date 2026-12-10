import type { ReactNode } from "react";

/**
 * Fila propia de la barra, bajo las herramientas de Excalidraw, cuando no cabe a su lado
 * (`railLayout`). Va como hija de `<Excalidraw>`: queda dentro de su contenedor y hereda su tema y
 * sus variables de isla. Sobre el lienzo (z 1–2) y bajo su interfaz (z 4: menús, biblioteca).
 * La altura y lo que Excalidraw baja para dejarle lugar están en globals.css (`data-rail-row`).
 */
export function RailRow({ children }: { children: ReactNode }) {
  return (
    <div data-rail-row className="pointer-events-none absolute inset-x-4 z-[3] flex justify-end *:pointer-events-auto">
      {children}
    </div>
  );
}
