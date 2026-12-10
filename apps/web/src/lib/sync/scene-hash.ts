import type { ElementVersion } from "@trazo/shared";

const DJB2_SEED = 5381;

/**
 * Igual a `hashElementsVersion` de Excalidraw 0.18.1 (djb2 sobre `versionNonce`). Lo usan
 * el sync y el dashboard sin cargar Excalidraw; una prueba lo fija contra valores conocidos.
 */
export function sceneVersionHash(elements: readonly Pick<ElementVersion, "versionNonce">[]): number {
  let hash = DJB2_SEED;
  for (const element of elements) hash = (hash << 5) + hash + element.versionNonce;
  return hash >>> 0;
}
