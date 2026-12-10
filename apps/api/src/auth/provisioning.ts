import type { ValidateUserInfoResult, ValidateUserInfoSource } from "better-auth";

/** Método con el que el plugin del e2e crea usuarios; ese plugin no existe en producción. */
export const E2E_PROVISIONING_METHOD = "e2e-test";

const GITHUB_PROVIDER_ID = "github";

export const NOT_ALLOWED: ValidateUserInfoResult = { error: "not_allowed" };

/** El id numérico es estable; el login de GitHub se puede cambiar y no sirve para autorizar. */
export function isAllowedGithubId(githubId: unknown, allowlist: readonly string[]): boolean {
  const id = typeof githubId === "number" || typeof githubId === "string" ? String(githubId) : "";
  return id !== "" && allowlist.includes(id);
}

/**
 * Registro cerrado: solo entra (y solo se crea) quien llega por GitHub con un id de la
 * allowlist. better-auth lo consulta al crear usuario, vincular cuenta y en cada inicio con
 * GitHub, antes de escribir en la base. Las passkeys solo las registra un usuario ya dentro.
 */
export function checkProvisioning(
  source: ValidateUserInfoSource,
  allowlist: readonly string[],
): ValidateUserInfoResult | undefined {
  if (source.method === E2E_PROVISIONING_METHOD) return undefined;
  const fromGithub = source.method === "oauth" && source.oauth?.providerId === GITHUB_PROVIDER_ID;
  if (fromGithub && isAllowedGithubId(source.oauth?.profile?.id, allowlist)) return undefined;
  return NOT_ALLOWED;
}
