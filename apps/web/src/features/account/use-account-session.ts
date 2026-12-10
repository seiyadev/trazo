import { useEffect } from "react";

import { toast } from "@/components/ui/toast";
import { refreshAccount } from "@/features/account/account-store";
import { readAuthReturn } from "@/features/account/auth-return";
import { getMessages } from "@/i18n";

/**
 * Mantiene al día el estado de la cuenta: al arrancar, al volver a la pestaña y al recuperar
 * la red. También avisa si GitHub regresó con un inicio de sesión rechazado.
 */
export function useAccountSession(): void {
  useEffect(() => {
    const failed = readAuthReturn(new URL(window.location.href));
    if (failed) {
      window.history.replaceState(window.history.state, "", failed.cleanUrl);
      const t = getMessages();
      toast({ title: t.account.signInFailed, description: t.errors[failed.error], variant: "error" });
    }

    void refreshAccount();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshAccount();
    };
    const onOnline = () => void refreshAccount();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, []);
}
