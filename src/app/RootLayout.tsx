import { useEffect } from "react";
import { Outlet, useNavigation } from "react-router";

import { UpdatePrompt } from "@/app/UpdatePrompt";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { runStartupMaintenance } from "@/lib/maintenance";

export function RootLayout() {
  const navigation = useNavigation();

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
    </TooltipProvider>
  );
}
