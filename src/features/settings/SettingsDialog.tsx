import { Download, HardDrive, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { downloadAndMarkBackup, restoreBackupWithToast } from "@/features/settings/backup-actions";
import { PenSettings } from "@/features/settings/PenSettings";
import { useLastBackupAt } from "@/features/dashboard/use-dashboard-data";
import { APP_NAME, APP_ORIGIN, APP_VERSION, EXCALIDRAW_VERSION, type ThemeMode } from "@/lib/constants";
import { formatBytes, formatDate, formatRelative } from "@/lib/format";
import { getStorageInfo, requestPersistentStorage, type StorageInfo } from "@/lib/storage";
import { useTheme } from "@/lib/theme";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? <SettingsBody /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border-default pt-4 first:border-t-0 first:pt-0">
      <h3 className="font-mono text-mono-sm text-fg-subtle uppercase">{title}</h3>
      {children}
    </section>
  );
}

function SettingsBody() {
  const mode = useTheme((state) => state.mode);
  const setMode = useTheme((state) => state.setMode);
  const lastBackupAt = useLastBackupAt();
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void getStorageInfo().then((info) => {
      if (active) setStorage(info);
    });
    return () => {
      active = false;
    };
  }, []);

  const askPersistence = async () => {
    const granted = await requestPersistentStorage();
    setStorage(await getStorageInfo());
    toast(
      granted
        ? { title: "Almacenamiento persistente activado", variant: "success" }
        : {
            title: "El navegador no lo concedió",
            description: "Instala Trazo como app (Dock o pantalla de inicio) y vuelve a intentarlo.",
            variant: "warning",
          },
    );
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>Ajustes</DialogTitle>
        <DialogDescription>
          Tus tableros se guardan solo en este navegador ({new URL(APP_ORIGIN).host}).
        </DialogDescription>
      </DialogHeader>

      <Section title="Tema">
        <ToggleGroup
          type="single"
          variant="outline"
          value={mode}
          onValueChange={(value) => value && setMode(value as ThemeMode)}
          aria-label="Tema"
          className="justify-start"
        >
          <ToggleGroupItem value="auto">Sistema</ToggleGroupItem>
          <ToggleGroupItem value="dark">Oscuro</ToggleGroupItem>
          <ToggleGroupItem value="light">Claro</ToggleGroupItem>
        </ToggleGroup>
      </Section>

      <Section title="Lápiz">
        <PenSettings />
      </Section>

      <Section title="Almacenamiento">
        <div className="flex items-start gap-3">
          <HardDrive className="mt-0.5 text-fg-subtle" size={16} strokeWidth={1.75} aria-hidden />
          <div className="grid gap-1 text-body-sm">
            <p className="text-fg-default">
              {storage?.persisted === true
                ? "Persistente: el navegador no borrará tus datos para liberar espacio."
                : storage?.persisted === false
                  ? "No persistente: el navegador podría borrar los datos si le falta espacio."
                  : "Este navegador no informa del estado de persistencia."}
            </p>
            {storage?.usage != null ? (
              <p className="font-mono text-mono-sm text-fg-subtle">
                En uso: {formatBytes(storage.usage)}
                {storage.quota ? ` de ${formatBytes(storage.quota)} disponibles` : ""}
              </p>
            ) : null}
          </div>
        </div>
        {storage?.persisted === false ? (
          <div>
            <Button variant="outline" size="sm" onClick={() => void askPersistence()}>
              Pedir almacenamiento persistente
            </Button>
          </div>
        ) : null}
      </Section>

      <Section title="Copia de seguridad">
        <p className="text-body-sm text-fg-muted">
          Un .zip con todos tus tableros (.excalidraw), carpetas, etiquetas y librería. Sirve también para pasar
          tus tableros a otro dispositivo.{" "}
          {lastBackupAt
            ? `Último backup: ${formatRelative(lastBackupAt)} (${formatDate(lastBackupAt)}).`
            : "Aún no has hecho ningún backup."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void downloadAndMarkBackup().finally(() => setBusy(false));
            }}
          >
            <Download size={16} strokeWidth={1.75} aria-hidden />
            Descargar backup
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
            <Upload size={16} strokeWidth={1.75} aria-hidden />
            Restaurar backup…
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            data-testid="restore-backup-input"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setBusy(true);
              void restoreBackupWithToast(file).finally(() => setBusy(false));
            }}
          />
        </div>
      </Section>

      <Section title="Acerca de">
        <p className="text-body-sm text-fg-muted">
          {APP_NAME} {APP_VERSION}. Funciona con{" "}
          <a
            className="text-accent-strong underline underline-offset-2"
            href="https://github.com/excalidraw/excalidraw"
            target="_blank"
            rel="noreferrer"
          >
            Excalidraw
          </a>{" "}
          {EXCALIDRAW_VERSION} (licencia MIT, © Excalidraw). {APP_NAME} no está afiliado a Excalidraw.
        </p>
      </Section>
    </div>
  );
}
