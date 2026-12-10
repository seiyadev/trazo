import { Switch } from "@/components/ui/switch";
import { useDeviceSettings } from "@/features/settings/use-device-settings";
import { updateDeviceSettings } from "@/lib/db/meta";
import type { DeviceSettings } from "@/lib/db/types";

type PenToggleKey = keyof Pick<DeviceSettings, "oneFingerPan" | "penHoverPreview">;

interface PenToggle {
  readonly key: PenToggleKey;
  readonly title: string;
  readonly description: string;
}

const PEN_TOGGLES: readonly PenToggle[] = [
  {
    key: "oneFingerPan",
    title: "Mover el lienzo con un dedo",
    description: "En modo lápiz los dedos nunca dibujan. Dos dedos siempre hacen zoom.",
  },
  {
    key: "penHoverPreview",
    title: "Vista previa del trazo",
    description: "Al acercar el lápiz sin tocar, muestra el grosor del trazo. iPad con hover y S Pen.",
  },
];

/** Preferencias del lápiz de este dispositivo. Se usa en Ajustes y en el menú del editor. */
export function PenSettings() {
  const settings = useDeviceSettings();

  return (
    <div className="grid gap-1" data-testid="pen-settings">
      {PEN_TOGGLES.map(({ key, title, description }) => {
        const id = `pen-setting-${key}`;
        return (
          // Toda la fila es el área táctil (≥ 44 px) y alterna el switch.
          <label key={key} htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
            <span className="grid gap-0.5">
              <span id={`${id}-title`} className="text-body-sm text-fg-default">
                {title}
              </span>
              <span id={`${id}-description`} className="text-body-sm text-fg-subtle">
                {description}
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
