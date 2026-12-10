import { useId } from "react";

import { Switch } from "@/components/ui/switch";
import { useDeviceSettings } from "@/features/settings/use-device-settings";
import { useT, type Messages } from "@/i18n";
import { updateDeviceSettings } from "@/lib/db/meta";
import type { DeviceSettings } from "@/lib/db/types";

type PenToggleKey = keyof Pick<DeviceSettings, "oneFingerPan" | "penHoverPreview">;

interface PenToggle {
  readonly key: PenToggleKey;
  readonly title: (t: Messages) => string;
  readonly description: (t: Messages) => string;
}

const PEN_TOGGLES: readonly PenToggle[] = [
  { key: "oneFingerPan", title: (t) => t.pen.oneFingerPan, description: (t) => t.pen.oneFingerPanDetail },
  { key: "penHoverPreview", title: (t) => t.pen.hoverPreview, description: (t) => t.pen.hoverPreviewDetail },
];

/** Preferencias del lápiz de este dispositivo. Se usa en Ajustes y en el menú del editor. */
export function PenSettings() {
  const t = useT();
  const settings = useDeviceSettings();
  const baseId = useId();

  return (
    <div className="grid gap-1" data-testid="pen-settings">
      {PEN_TOGGLES.map(({ key, title, description }) => {
        const id = `${baseId}-${key}`;
        return (
          // Toda la fila es el área táctil (≥ 44 px) y alterna el switch.
          <label key={key} htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
            <span className="grid gap-0.5">
              <span id={`${id}-title`} className="text-body-sm text-fg-default">
                {title(t)}
              </span>
              <span id={`${id}-description`} className="text-body-sm text-fg-muted">
                {description(t)}
              </span>
            </span>
            <Switch
              id={id}
              aria-labelledby={`${id}-title`}
              aria-describedby={`${id}-description`}
              checked={settings?.[key] ?? false}
              disabled={!settings}
              onCheckedChange={(checked) => void updateDeviceSettings({ [key]: checked })}
            />
          </label>
        );
      })}
    </div>
  );
}
