import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import { useAppUpdate } from "@/app/update-store";
import { dismissToast, toast } from "@/components/ui/toast";
import { useT } from "@/i18n";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Registra el service worker. Una versión nueva nunca recarga por sí sola (podría
 * interrumpir un trazo): un toast ofrece "Recargar"; los tableros se autoguardan.
 */
export function UpdatePrompt() {
  const t = useT();
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      setInterval(() => void registration.update().catch(() => {}), CHECK_EVERY_MS);
    },
  });

  useEffect(() => {
    useAppUpdate.setState({ ready: needRefresh, apply: needRefresh ? () => void updateServiceWorker(true) : null });
  }, [needRefresh, updateServiceWorker]);

  useEffect(() => {
    if (!needRefresh) return;
    const id = toast({
      title: t.update.title,
      description: t.update.detail,
      duration: DAY_MS,
      persistent: true,
      action: { label: t.common.reload, onClick: () => void updateServiceWorker(true), altText: t.update.reloadApp },
    });
    return () => dismissToast(id);
  }, [needRefresh, updateServiceWorker, t]);

  useEffect(() => {
    if (!offlineReady) return;
    toast({ title: t.update.offlineReady, variant: "success" });
    setOfflineReady(false);
  }, [offlineReady, setOfflineReady, t]);

  return null;
}
