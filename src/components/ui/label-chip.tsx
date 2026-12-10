import * as React from "react";
import { cva } from "class-variance-authority";

import { useT } from "@/i18n";
import { cn } from "@/lib/cn";
import type { LabelColor } from "@/lib/constants";
import { isPaletteColor, readableTextOn, type LabelColorValue } from "@/lib/labels/colors";

// Mapa estático: Tailwind solo puede generar las clases que ve en el código fuente.
const fill: Record<LabelColor, string> = {
  green: "bg-label-green text-label-green-fg",
  yellow: "bg-label-yellow text-label-yellow-fg",
  orange: "bg-label-orange text-label-orange-fg",
  red: "bg-label-red text-label-red-fg",
  purple: "bg-label-purple text-label-purple-fg",
  blue: "bg-label-blue text-label-blue-fg",
  sky: "bg-label-sky text-label-sky-fg",
  lime: "bg-label-lime text-label-lime-fg",
  pink: "bg-label-pink text-label-pink-fg",
  black: "bg-label-black text-label-black-fg",
};

const labelChipVariants = cva(
  "inline-block shrink-0 align-middle shadow-[inset_0_0_0_1px_var(--label-ring)]",
  {
    variants: {
      size: {
        bar: "h-2 w-10 rounded-control",
        chip: "h-5 min-w-10 max-w-full truncate rounded-control px-2 py-0.5 font-mono text-label",
      },
    },
    defaultVariants: { size: "chip" },
  },
);

type LabelChipProps = Omit<React.ComponentProps<"span">, "color" | "children"> & {
  /** Clave de paleta (tokens con tema) o `#rrggbb` personalizado (mismo relleno en ambos temas). */
  color: LabelColorValue | string;
  name?: string | null;
  /** `bar`: barra colapsada de 8px (frente de la tarjeta). `chip`: chip expandido con el nombre. */
  size?: "bar" | "chip";
  /** Junto a un texto que ya nombra la etiqueta: solo color, oculto a lectores de pantalla. */
  decorative?: boolean;
};

/** Etiqueta de tablero estilo Trello. */
function LabelChip({ color, name, size = "chip", decorative = false, className, style, ...props }: LabelChipProps) {
  const t = useT();
  const label = name?.trim() || undefined;
  const showText = size === "chip" && label !== undefined;
  const palette = isPaletteColor(color);
  // Los rellenos personalizados son datos del usuario: color en línea, texto elegido por contraste (DESIGN.md "Label palette").
  const customStyle = palette ? undefined : { backgroundColor: color, color: readableTextOn(color) };
  // "black" se muestra como gris.
  const colorName = palette ? t.labels.colors[color as LabelColor] : t.labels.custom(color);
  const accessibleName = t.labels.tag(label ?? colorName);
  const a11y = decorative ? { "aria-hidden": true } : showText ? {} : { role: "img", "aria-label": accessibleName };

  return (
    <span
      data-slot="label-chip"
      data-color={palette ? color : "custom"}
      data-size={size}
      // Los chips y barras solo de color igual necesitan un nombre accesible.
      {...a11y}
      className={cn(labelChipVariants({ size }), palette && fill[color as LabelColor], className)}
      style={{ ...customStyle, ...style }}
      {...props}
    >
      {showText ? label : null}
    </span>
  );
}

export { LabelChip, labelChipVariants, type LabelChipProps };
