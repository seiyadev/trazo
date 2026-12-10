import { authErrorCallbackPath, loadAuthClient, unwrap } from "@/features/account/auth-client";
import { markSignedOut, refreshAccount } from "@/features/account/account-store";

export interface PasskeySummary {
  id: string;
  name: string | null;
  createdAt: Date;
}

/** Redirige a GitHub; al volver, la app arranca con la sesión ya puesta. */
export async function signInWithGithub(): Promise<void> {
  const client = await loadAuthClient();
  unwrap(
    await client.signIn.social({
      provider: "github",
      callbackURL: "/",
      errorCallbackURL: authErrorCallbackPath(),
    }),
  );
}

export async function signInWithPasskey(): Promise<void> {
  const client = await loadAuthClient();
  unwrap(await client.signIn.passkey());
  await refreshAccount();
}

export async function addPasskey(): Promise<void> {
  const client = await loadAuthClient();
  unwrap(await client.passkey.addPasskey());
}

export async function listPasskeys(): Promise<PasskeySummary[]> {
  const client = await loadAuthClient();
  const passkeys = unwrap(await client.passkey.listUserPasskeys()) ?? [];
  return passkeys.map((passkey) => ({
    id: passkey.id,
    name: passkey.name ?? null,
    createdAt: new Date(passkey.createdAt),
  }));
}

export async function deletePasskey(id: string): Promise<void> {
  const client = await loadAuthClient();
  unwrap(await client.passkey.deletePasskey({ id }));
}

/** Sesiones de este usuario en otros dispositivos (sin contar esta). */
export async function countOtherSessions(): Promise<number> {
  const client = await loadAuthClient();
  const [sessions, current] = await Promise.all([client.listSessions(), client.getSession()]);
  const currentToken = unwrap(current)?.session.token;
  return (unwrap(sessions) ?? []).filter((session) => session.token !== currentToken).length;
}

export async function signOutOtherDevices(): Promise<void> {
  const client = await loadAuthClient();
  unwrap(await client.revokeOtherSessions());
}

export async function signOut(): Promise<void> {
  const client = await loadAuthClient();
  unwrap(await client.signOut());
  markSignedOut();
}
