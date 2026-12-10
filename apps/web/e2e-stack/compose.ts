import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const COMPOSE_FILES = ["-f", "compose.yml", "-f", "compose.local.yml"];
const COMPOSE_TIMEOUT_MS = 120_000;

/** `docker compose` sobre el stack local (producción + override), sin lanzar si falla. */
export function composeResult(args: string[], input?: string): SpawnSyncReturns<string> {
  return spawnSync("docker", ["compose", ...COMPOSE_FILES, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    input,
    timeout: COMPOSE_TIMEOUT_MS,
  });
}

/** Igual que `composeResult`, pero un código distinto de 0 es un error con la salida de Docker. */
export function compose(args: string[], input?: string): string {
  const result = composeResult(args, input);
  if (result.status !== 0) {
    throw new Error(`docker compose ${args.join(" ")} falló (${result.status}):\n${result.stderr}${result.stdout}`);
  }
  return result.stdout;
}
