import { useLiveQuery } from "dexie-react-hooks";

import { getDeviceSettings } from "@/lib/db/meta";
import type { DeviceSettings } from "@/lib/db/types";

/** Preferencias del dispositivo en vivo; `undefined` mientras la primera lectura está en curso. */
export function useDeviceSettings(): DeviceSettings | undefined {
  return useLiveQuery(getDeviceSettings, []);
}
