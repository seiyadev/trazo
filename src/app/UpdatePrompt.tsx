import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import { dismissToast, toast } from "@/components/ui/toast";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Registra el service worker. Una versión nueva nunca recarga por sí sola (podría
 * interrumpir un trazo): un toast ofrece "Recargar"; los tableros se autoguardan.
 */
export function UpdatePrompt() {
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
    if (!needRefresh) return;
    const id = toast({
      title: "Nueva versión de Trazo",
      description: "Tus tableros están guardados. Recarga cuando te venga bien.",
      duration: DAY_MS,
      action: { label: "Recargar", onClick: () => void updateServiceWorker(true), altText: "Recargar la app" },
    });
    return () => dismissToast(id);
  }, [needRefresh, updateServiceWorker]);

  useEffect(() => {
    if (!offlineReady) return;
    toast({ title: "Listo para usar sin conexión", variant: "success" });
    setOfflineReady(false);
  }, [offlineReady, setOfflineReady]);

  return null;
}
