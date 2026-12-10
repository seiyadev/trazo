import { Download, HardDrive, RefreshCw, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useAppUpdate } from "@/app/update-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLastBackupAt } from "@/features/dashboard/use-dashboard-data";
import { downloadAndMarkBackup, restoreBackupWithToast } from "@/features/settings/backup-actions";
import { PenSettings } from "@/features/settings/PenSettings";
import {
  errorMessage,
  LANGUAGE_PREFERENCES,
  LOCALE_NAMES,
  useLocale,
  useLocaleStore,
  useT,
  type LanguagePreference,
} from "@/i18n";
import { APP_ORIGIN, APP_VERSION, EXCALIDRAW_VERSION, type ThemeMode } from "@/lib/constants";
import { formatBytes, formatDate, formatRelative } from "@/lib/format";
import { getStorageInfo, requestPersistentStorage, type StorageInfo } from "@/lib/storage";
import { useTheme } from "@/lib/theme";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;
const THEME_MODES: readonly ThemeMode[] = ["auto", "dark", "light"];
/** Nombre propio: no se traduce. */
const EXCALIDRAW = "Excalidraw";
const EXCALIDRAW_REPO = "https://github.com/excalidraw/excalidraw";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open ? <SettingsBody /> : null}</DialogContent>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border-default pt-5 first:border-t-0 first:pt-0">
      <h3 className="font-mono text-label text-fg-subtle uppercase">{title}</h3>
      {children}
    </section>
  );
}

function ThemeSection() {
  const t = useT();
  const mode = useTheme((state) => state.mode);
  const setMode = useTheme((state) => state.setMode);

  return (
    <Section title={t.settings.theme}>
      <ToggleGroup
        type="single"
        variant="outline"
        value={mode}
        onValueChange={(value) => value && setMode(value as ThemeMode)}
        aria-label={t.settings.theme}
        className="flex-wrap justify-start"
      >
        {THEME_MODES.map((value) => (
          <ToggleGroupItem key={value} value={value}>
            {t.settings.themes[value]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Section>
  );
}

function LanguageSection() {
  const t = useT();
  const preference = useLocaleStore((state) => state.preference);
  const setPreference = useLocaleStore((state) => state.setPreference);

  return (
    <Section title={t.settings.language}>
      <ToggleGroup
        type="single"
        variant="outline"
        value={preference}
        onValueChange={(value) => value && setPreference(value as LanguagePreference)}
        aria-label={t.settings.language}
        className="flex-wrap justify-start"
      >
        {LANGUAGE_PREFERENCES.map((value) =>
          value === "auto" ? (
            <ToggleGroupItem key={value} value={value}>
              {t.settings.languageAuto}
            </ToggleGroupItem>
          ) : (
            // Cada idioma se nombra en sí mismo y lo declara, para que el lector lo pronuncie bien (WCAG 3.1.2).
            <ToggleGroupItem key={value} value={value} lang={value}>
              {LOCALE_NAMES[value]}
            </ToggleGroupItem>
          ),
        )}
      </ToggleGroup>
    </Section>
  );
}

function StorageSection() {
  const t = useT();
  const locale = useLocale();
  const [storage, setStorage] = useState<StorageInfo | null>(null);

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
    try {
      const granted = await requestPersistentStorage();
      setStorage(await getStorageInfo());
      toast(
        granted
          ? { title: t.settings.persistenceGranted, variant: "success" }
          : { title: t.settings.persistenceDenied, description: t.settings.persistenceDeniedDetail, variant: "warning" },
      );
    } catch (error) {
      toast({ title: t.settings.persistenceDenied, description: errorMessage(error, t), variant: "error" });
    }
  };

  const status =
    storage === null
      ? t.settings.storageChecking
      : storage.persisted === true
        ? t.settings.persisted
        : storage.persisted === false
          ? t.settings.notPersisted
          : t.settings.persistenceUnknown;

  return (
    <Section title={t.settings.storage}>
      <div className="flex items-start gap-3">
        <HardDrive className="mt-0.5 shrink-0 text-fg-subtle" size={16} strokeWidth={1.75} aria-hidden />
        <div className="grid gap-1 text-body-sm">
          <p className="text-fg-default">{status}</p>
          {storage?.usage != null ? (
            <p className="font-mono text-label text-fg-muted">
              {t.settings.usage(
                formatBytes(storage.usage, locale),
                storage.quota ? formatBytes(storage.quota, locale) : null,
              )}
            </p>
          ) : null}
        </div>
      </div>
      {storage?.persisted === false ? (
        <div>
          <Button variant="outline" size="sm" onClick={() => void askPersistence()}>
            {t.settings.askPersistence}
          </Button>
        </div>
      ) : null}
    </Section>
  );
}

function BackupSection() {
  const t = useT();
  const locale = useLocale();
  const lastBackupAt = useLastBackupAt();
  const [busy, setBusy] = useState<"download" | "restore" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const run = (kind: "download" | "restore", task: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    void task().finally(() => setBusy(null));
  };

  return (
    <Section title={t.settings.backup}>
      <p className="text-body-sm text-fg-muted">
        {t.settings.backupDetail}{" "}
        {lastBackupAt
          ? t.settings.lastBackup(formatRelative(lastBackupAt, locale), formatDate(lastBackupAt, locale))
          : t.settings.noBackup}
      </p>
      <div className="flex flex-wrap gap-2">
        {/* aria-disabled en vez de disabled: el botón conserva el foco mientras trabaja. */}
        <Button size="sm" aria-disabled={busy !== null || undefined} onClick={() => run("download", downloadAndMarkBackup)}>
          <Download {...ICON} />
          {busy === "download" ? t.backup.downloading : t.settings.downloadBackup}
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-disabled={busy !== null || undefined}
          onClick={() => (busy ? undefined : fileInput.current?.click())}
        >
          <Upload {...ICON} />
          {t.settings.restoreBackup}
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
            if (file) run("restore", () => restoreBackupWithToast(file));
          }}
        />
      </div>
    </Section>
  );
}

function AboutSection() {
  const t = useT();
  const updateReady = useAppUpdate((state) => state.ready);
  const applyUpdate = useAppUpdate((state) => state.apply);

  return (
    <Section title={t.settings.about}>
      <p className="text-body-sm text-fg-muted">
        {t.settings.aboutBefore(APP_VERSION)}
        <a
          className="text-accent-strong underline underline-offset-2"
          href={EXCALIDRAW_REPO}
          target="_blank"
          rel="noreferrer"
        >
          {EXCALIDRAW}
        </a>
        {t.settings.aboutAfter(EXCALIDRAW_VERSION)}
      </p>
      {/* El toast de versión nueva se puede descartar: aquí la actualización sigue disponible. */}
      {updateReady && applyUpdate ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-body-sm text-fg-default">{t.settings.updateReady}</p>
          <Button size="sm" onClick={applyUpdate}>
            <RefreshCw {...ICON} />
            {t.settings.update}
          </Button>
        </div>
      ) : null}
    </Section>
  );
}

function SettingsBody() {
  const t = useT();

  return (
    <div className="grid gap-6">
      <DialogHeader>
        <DialogTitle>{t.settings.title}</DialogTitle>
        <DialogDescription>{t.settings.detail(new URL(APP_ORIGIN).host)}</DialogDescription>
      </DialogHeader>
      <ThemeSection />
      <LanguageSection />
      <Section title={t.settings.pen}>
        <PenSettings />
      </Section>
      <StorageSection />
      <BackupSection />
      <AboutSection />
    </div>
  );
}
