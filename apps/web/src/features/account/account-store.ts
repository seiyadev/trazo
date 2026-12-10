import { type Account, accountSchema } from "@trazo/shared";
import { create } from "zustand";

import { apiFetch } from "@/lib/api/client";
import { isAppError } from "@/lib/errors";

/**
 * - `checking`: aún no se sabe (primer arranque o recarga).
 * - `signed-out`: el servidor respondió que no hay sesión; la app funciona igual, solo local.
 * - `signed-in`: sesión válida.
 * - `unreachable`: sin red o sin servidor; se conserva la última cuenta conocida para la UI.
 */
export type AccountStatus = "checking" | "signed-out" | "signed-in" | "unreachable";

interface AccountState {
  status: AccountStatus;
  account: Account | null;
}

export const useAccount = create<AccountState>(() => ({ status: "checking", account: null }));

let inflight: Promise<void> | null = null;

/** Pregunta al servidor por la sesión. Llamadas simultáneas comparten la misma petición. */
export function refreshAccount(): Promise<void> {
  inflight ??= fetchAccount().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function fetchAccount(): Promise<void> {
  try {
    const account = await apiFetch("/me", { schema: accountSchema });
    useAccount.setState({ status: "signed-in", account });
  } catch (error) {
    if (isAppError(error) && error.code === "auth/required") {
      useAccount.setState({ status: "signed-out", account: null });
      return;
    }
    useAccount.setState({ status: "unreachable" });
  }
}

export function markSignedOut(): void {
  useAccount.setState({ status: "signed-out", account: null });
}
