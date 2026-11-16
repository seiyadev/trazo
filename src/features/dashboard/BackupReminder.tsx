import { ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { downloadAndMarkBackup } from "@/features/settings/backup-actions";

export function BackupReminder() {
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (dismissed) return null;

  return (
    <div
      role="status"
      data-testid="backup-reminder"
      className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-warning-bg px-4 py-3 md:mx-6"
    >
      <ShieldAlert className="text-warning" size={16} strokeWidth={1.75} aria-hidden />
      <p className="min-w-0 flex-1 text-body-sm text-fg-default">
        Hace tiempo que no haces un backup. Tus tableros solo viven en este navegador.
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setDismissed(true)}>
          Más tarde
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void downloadAndMarkBackup().finally(() => setBusy(false));
          }}
        >
          Hacer backup
        </Button>
      </div>
    </div>
  );
}
