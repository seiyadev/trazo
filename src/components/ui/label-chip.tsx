import * as React from "react";
import { cva } from "class-variance-authority";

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
        bar: "h-2 w-10 rounded-xs",
        chip: "h-5 min-w-10 max-w-full truncate rounded-sm px-2 py-0.5 font-mono text-mono-sm",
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
};

/** Nombre visible de una clave de paleta ("black" se muestra como gris). */
const COLOR_NAMES: Record<LabelColor, string> = {
  green: "Verde",
  yellow: "Amarillo",
  orange: "Naranja",
  red: "Rojo",
  purple: "Morado",
  blue: "Azul",
  sky: "Celeste",
  lime: "Lima",
  pink: "Rosa",
  black: "Gris",
};

export function paletteColorName(value: string) {
  return COLOR_NAMES[value as LabelColor] ?? value;
}

/** Etiqueta de tablero estilo Trello. Segura para server components. */
function LabelChip({ color, name, size = "chip", className, style, ...props }: LabelChipProps) {
  const label = name?.trim() || undefined;
  const showText = size === "chip" && label !== undefined;
  const palette = isPaletteColor(color);
  // Los rellenos personalizados son datos del usuario: color en línea, texto elegido por contraste (DESIGN.md "Label palette").
  const customStyle = palette ? undefined : { backgroundColor: color, color: readableTextOn(color) };
  const colorName = palette ? paletteColorName(color) : `Personalizado ${color}`;

  return (
    <span
      data-slot="label-chip"
      data-color={palette ? color : "custom"}
      data-size={size}
      // Los chips y barras solo de color igual necesitan un nombre accesible.
      {...(showText ? {} : { role: "img", "aria-label": label ? `Etiqueta ${label}` : `Etiqueta ${colorName}` })}
      title={size === "bar" ? (label ?? `Etiqueta ${colorName}`) : undefined}
      className={cn(labelChipVariants({ size }), palette && fill[color as LabelColor], className)}
      style={{ ...customStyle, ...style }}
      {...props}
    >
      {showText ? label : null}
    </span>
  );
}

export { LabelChip, labelChipVariants, type LabelChipProps };
