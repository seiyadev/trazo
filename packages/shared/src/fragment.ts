/** Lee un parámetro del fragmento sin `URLSearchParams` (el paquete no asume navegador ni Node). */
export function fragmentParam(hash: string, name: string): string | null {
  for (const pair of hash.replace(/^#/, "").split("&")) {
    const [key, value = ""] = pair.split("=");
    if (key !== name || !value) continue;
    try {
      return decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  return null;
}
