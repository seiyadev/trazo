import { LABEL_COLORS, type LabelColor } from "@/lib/constants";

/** Una clave de paleta (con tema) o un `#rrggbb` personalizado en minúsculas (igual en ambos temas). */
export type LabelColorValue = LabelColor | `#${string}`;

const HEX = /^#[0-9a-f]{6}$/;

export function isPaletteColor(value: string): value is LabelColor {
  return (LABEL_COLORS as readonly string[]).includes(value);
}

export function isHexColor(value: string): value is `#${string}` {
  return HEX.test(value);
}

/** `#RGB`, `#RRGGBB` (con o sin `#`, en mayúsculas o minúsculas) → `#rrggbb`; null si no es válido. */
export function normalizeHex(input: string): `#${string}` | null {
  const raw = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(raw)) return `#${[...raw].map((c) => c + c).join("")}`;
  if (/^[0-9a-f]{6}$/.test(raw)) return `#${raw}`;
  return null;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Color de texto para un relleno de etiqueta personalizado: negro o blanco, el que más contraste.
 * El negro/blanco puros (no los tokens ink) garantizan ≥ 4.58:1 para cualquier relleno (WCAG AA).
 */
export function readableTextOn(hex: string): "#000000" | "#ffffff" {
  return contrastRatio(hex, "#000000") >= contrastRatio(hex, "#ffffff") ? "#000000" : "#ffffff";
}
