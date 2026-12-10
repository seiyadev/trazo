import type { ServerBackup } from "@trazo/shared";
import { CloudUpload, Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useAccount } from "@/features/account/account-store";
import { errorMessage, useLocale, useT } from "@/i18n";
import { createServerBackup, listServerBackups, serverBackupDownloadUrl } from "@/lib/api/backups";
import { formatBytes, formatDate } from "@/lib/format";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

type ListState = { status: "loading" } | { status: "ready"; backups: ServerBackup[] } | { status: "error"; error: unknown };

/** Copias semanales que guarda el servidor; solo con sesión (sin cuenta no hay nada que listar). */
export function ServerBackups() {
  const signedIn = useAccount((state) => state.status === "signed-in");
  return signedIn ? <ServerBackupList /> : null;
}

function ServerBackupList() {
  const t = useT();
  const locale = useLocale();
  const [list, setList] = useState<ListState>({ status: "loading" });
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    () =>
      listServerBackups().then(
        (backups): ListState => ({ status: "ready", backups }),
        (error: unknown): ListState => ({ status: "error", error }),
      ),
    [],
  );

  useEffect(() => {
    let active = true;
    void load().then((next) => active && setList(next));
    return () => {
      active = false;
    };
  }, [load]);

  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      await createServerBackup();
      toast({ title: t.serverBackups.created, variant: "success" });
      setList(await load());
    } catch (error) {
      toast({ title: t.serverBackups.createFailed, description: errorMessage(error, t), variant: "error" });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="grid gap-2" data-testid="server-backups">
      <h4 className="text-body-sm font-medium text-fg-default">{t.serverBackups.title}</h4>
      <p className="text-body-sm text-fg-muted">{t.serverBackups.detail}</p>
      {list.status === "loading" ? <p className="text-body-sm text-fg-muted">{t.serverBackups.loading}</p> : null}
      {list.status === "error" ? (
        <p className="text-body-sm text-fg-muted" role="alert">
          {t.serverBackups.loadFailed}: {errorMessage(list.error, t)}
        </p>
      ) : null}
      {list.status === "ready" && list.backups.length === 0 ? (
        <p className="text-body-sm text-fg-muted">{t.serverBackups.empty}</p>
      ) : null}
      {list.status === "ready" && list.backups.length > 0 ? (
        <ul className="grid gap-1">
          {list.backups.map((backup) => {
            const date = formatDate(backup.createdAt, locale);
            return (
              <li key={backup.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-body-sm text-fg-default">
                  {date} <span className="text-fg-muted">· {t.serverBackups.summary(backup.boardCount, formatBytes(backup.size, locale))}</span>
                </span>
                <Button asChild variant="ghost" size="sm">
                  <a href={serverBackupDownloadUrl(backup.id)} download aria-label={t.serverBackups.downloadLabel(date)}>
                    <Download {...ICON} />
                    {t.serverBackups.download}
                  </a>
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div>
        <Button variant="outline" size="sm" aria-disabled={creating || undefined} onClick={() => void create()}>
          <CloudUpload {...ICON} />
          {creating ? t.serverBackups.creating : t.serverBackups.createNow}
        </Button>
      </div>
    </div>
  );
}
