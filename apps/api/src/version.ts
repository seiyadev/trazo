import { readFileSync } from "node:fs";

/** La versión viaja en package.json, que se copia junto a dist/ en la imagen. */
export function readAppVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
  };
  return pkg.version;
}
