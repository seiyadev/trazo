/** Colores de colaborador (fondo del puntero y trazo del nombre), uno por adjetivo de color. */
export const COLLABORATOR_COLORS = [
  { background: "#a5d8ff", stroke: "#1971c2" },
  { background: "#b2f2bb", stroke: "#2f9e44" },
  { background: "#ffd8a8", stroke: "#e8590c" },
  { background: "#d0bfff", stroke: "#6741d9" },
  { background: "#96f2d7", stroke: "#0c8599" },
  { background: "#fcc2d7", stroke: "#c2255c" },
  { background: "#ffec99", stroke: "#e67700" },
  { background: "#bac8ff", stroke: "#3b5bdb" },
  { background: "#ffc9c9", stroke: "#e03131" },
  { background: "#c3fae8", stroke: "#099268" },
] as const;

/** El dueño se distingue con el color de la marca de Excalidraw. */
export const OWNER_COLOR = { background: "#e5dbff", stroke: "#5f3dc4" } as const;

export interface GuestNames {
  /** Un adjetivo por color de COLLABORATOR_COLORS, en el mismo orden. */
  colors: readonly string[];
  animals: readonly string[];
  name: (animal: string, color: string) => string;
}

export interface Identity {
  name: string;
  color: { background: string; stroke: string };
}

/** Nombre y color al azar para un invitado ("Nutria azul" con puntero azul). */
export function guestIdentity(names: GuestNames, random: () => number = Math.random): Identity {
  const colorIndex = Math.floor(random() * Math.min(names.colors.length, COLLABORATOR_COLORS.length));
  const animal = names.animals[Math.floor(random() * names.animals.length)]!;
  return { name: names.name(animal, names.colors[colorIndex]!), color: { ...COLLABORATOR_COLORS[colorIndex]! } };
}
