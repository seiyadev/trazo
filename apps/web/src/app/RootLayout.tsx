import { useEffect } from "react";
import { Outlet, useNavigation } from "react-router";

import { UpdatePrompt } from "@/app/UpdatePrompt";
import { toast, Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SyncOwnerDialog } from "@/features/account/SyncOwnerDialog";
import { useAccountSession } from "@/features/account/use-account-session";
import { useDeviceSync } from "@/features/account/use-device-sync";
import { getMessages } from "@/i18n";
import { flushBeforeClose } from "@/lib/db/close-guard";
import { db } from "@/lib/db/schema";
import { runStartupMaintenance } from "@/lib/maintenance";

const reload = () => window.location.reload();

/**
 * Otra pestaña con una versión nueva necesita actualizar el esquema: esta guarda lo pendiente,
 * cierra su conexión para no bloquearla y pide recargar. Si la bloqueada es esta, se pide cerrar
 * las demás.
 */
function useDatabaseUpgradeNotices() {
  useEffect(() => {
    const onVersionChange = () => {
      void flushBeforeClose().finally(() => {
        db.close();
        showReloadNotice();
      });
      // `false` evita que Dexie cierre de inmediato: primero hay que escribir lo pendiente.
      return false;
    };
    const showReloadNotice = () => {
      const t = getMessages();
      toast({
        title: t.update.otherTab,
        description: t.update.otherTabDetail,
        variant: "warning",
        persistent: true,
        duration: Infinity,
        action: { label: t.common.reload, onClick: reload, altText: t.update.reloadApp },
      });
    };
    const onBlocked = () => {
      const t = getMessages();
      toast({ title: t.update.blocked, description: t.update.blockedDetail, variant: "warning" });
    };
    db.on("versionchange", onVersionChange);
    db.on("blocked", onBlocked);
    return () => {
      db.on("versionchange").unsubscribe(onVersionChange);
      db.on("blocked").unsubscribe(onBlocked);
    };
  }, []);
}

export function RootLayout() {
  const navigation = useNavigation();
  useDatabaseUpgradeNotices();
  useAccountSession();
  useDeviceSync();

  useEffect(() => {
    void runStartupMaintenance();
  }, []);

  return (
    <TooltipProvider>
      {navigation.state === "loading" ? (
        <div
          aria-hidden
          className="fixed inset-x-0 top-0 z-(--z-toast) h-0.5 animate-pulse bg-accent"
        />
      ) : null}
      <Outlet />
      <Toaster />
      <UpdatePrompt />
      <SyncOwnerDialog />
    </TooltipProvider>
  );
}
