import { useMemo, useSyncExternalStore } from "react";

import { RAIL_BREAKPOINTS, type RailLayout, railLayout } from "@/features/editor/rail-layout";

function subscribe(onChange: () => void): () => void {
  const queries = RAIL_BREAKPOINTS.map((width) => window.matchMedia(`(min-width: ${width}px)`));
  for (const query of queries) query.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
}

/** Cuántos cortes alcanza la ventana: el número cambia solo al cruzar uno, no en cada `resize`. */
const breakpointsReached = () => RAIL_BREAKPOINTS.filter((width) => window.innerWidth >= width).length;

/** Disposición de la barra del editor según el ancho de la ventana (el editor la ocupa entera). */
export function useRailLayout(inRoom: boolean): RailLayout {
  const reached = useSyncExternalStore(subscribe, breakpointsReached);
  // Entre dos cortes la disposición no cambia: basta con el último alcanzado (están en orden).
  const width = reached === 0 ? 0 : RAIL_BREAKPOINTS[reached - 1]!;
  return useMemo(() => railLayout(width, inRoom), [width, inRoom]);
}
