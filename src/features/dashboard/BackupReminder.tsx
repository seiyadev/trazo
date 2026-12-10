import { ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { downloadAndMarkBackup } from "@/features/settings/backup-actions";
import { useT } from "@/i18n";

export function BackupReminder() {
  const t = useT();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (dismissed) return null;

  return (
    <section
      aria-label={t.backup.reminderAction}
      data-testid="backup-reminder"
      className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-warning-bg px-5 py-3 md:mx-6"
    >
      <ShieldAlert className="text-warning" size={16} strokeWidth={1.75} aria-hidden />
      <p className="min-w-0 flex-1 text-body-sm text-fg-default">{t.backup.reminder}</p>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setDismissed(true)}>
          {t.common.later}
        </Button>
        <Button
          size="sm"
          // aria-disabled en vez de disabled: el botón conserva el foco mientras descarga.
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busy) return;
            setBusy(true);
            void downloadAndMarkBackup().finally(() => setBusy(false));
          }}
        >
          {busy ? t.backup.downloading : t.backup.reminderAction}
        </Button>
      </div>
    </section>
  );
}
