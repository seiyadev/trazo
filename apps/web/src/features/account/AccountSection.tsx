import { KeyRound, LogIn, LogOut, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  addPasskey,
  countOtherSessions,
  deletePasskey,
  listPasskeys,
  type PasskeySummary,
  signInWithGithub,
  signInWithPasskey,
  signOut,
  signOutOtherDevices,
} from "@/features/account/account-actions";
import { refreshAccount, useAccount } from "@/features/account/account-store";
import { AccountAvatar } from "@/features/account/AccountAvatar";
import { SyncStatusLabel } from "@/features/account/SyncStatusLabel";
import { syncNow } from "@/features/account/use-device-sync";
import { Section } from "@/features/settings/Section";
import { errorMessage, useLocale, useT } from "@/i18n";
import { isAppError } from "@/lib/errors";
import { formatDate, formatRelative } from "@/lib/format";
import { useSyncStatus } from "@/lib/sync/sync-store";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;

/** Cerrar el diálogo de passkey del sistema no es un error que haya que mostrar. */
function isCancelled(error: unknown): boolean {
  return isAppError(error) && error.code === "auth/cancelled";
}

/** Ejecuta una acción de cuenta mostrando un toast si falla; evita dobles toques mientras corre. */
function useAccountAction() {
  const t = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async (key: string, task: () => Promise<void>, errorTitle = t.account.signInFailed) => {
      if (busy) return;
      setBusy(key);
      try {
        await task();
      } catch (error) {
        if (!isCancelled(error)) {
          toast({ title: errorTitle, description: errorMessage(error, t), variant: "error" });
        }
      } finally {
        setBusy(null);
      }
    },
    [busy, t],
  );
  return { busy, run };
}

export function AccountSection() {
  const t = useT();
  const status = useAccount((state) => state.status);

  useEffect(() => {
    void refreshAccount();
  }, []);

  return (
    <Section title={t.settings.account}>
      {status === "signed-in" ? <SignedIn /> : <SignedOut />}
    </Section>
  );
}

function SignedOut() {
  const t = useT();
  const status = useAccount((state) => state.status);
  const { busy, run } = useAccountAction();

  if (status === "checking") return <p className="text-body-sm text-fg-muted">{t.account.checking}</p>;

  return (
    <>
      <p className="text-body-sm text-fg-muted">
        {status === "unreachable" ? t.account.unreachable : t.account.signedOutDetail}
      </p>
      <div className="flex flex-wrap gap-2">
        {status === "unreachable" ? (
          <Button variant="outline" size="sm" onClick={() => void refreshAccount()}>
            <RefreshCw {...ICON} />
            {t.common.retry}
          </Button>
        ) : (
          <>
            <Button size="sm" aria-disabled={busy !== null || undefined} onClick={() => void run("github", signInWithGithub)}>
              <LogIn {...ICON} />
              {t.account.signInGithub}
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-disabled={busy !== null || undefined}
              onClick={() => void run("passkey", signInWithPasskey)}
            >
              <KeyRound {...ICON} />
              {t.account.signInPasskey}
            </Button>
          </>
        )}
      </div>
    </>
  );
}

function SignedIn() {
  const t = useT();
  const account = useAccount((state) => state.account);
  const { busy, run } = useAccountAction();
  const [otherSessions, setOtherSessions] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    countOtherSessions().then(
      (count) => active && setOtherSessions(count),
      () => active && setOtherSessions(null),
    );
    return () => {
      active = false;
    };
  }, []);

  if (!account) return null;

  const onSignOut = () =>
    run(
      "sign-out",
      async () => {
        await signOut();
        toast({ title: t.account.signedOut, variant: "success" });
      },
      t.errors.title,
    );

  const onSignOutOthers = () =>
    run(
      "others",
      async () => {
        await signOutOtherDevices();
        setOtherSessions(0);
        toast({ title: t.account.signedOutOthers, variant: "success" });
      },
      t.errors.title,
    );

  return (
    <>
      <div className="flex items-center gap-3">
        <AccountAvatar account={account} size={36} />
        <p className="text-body-sm text-fg-default" data-testid="account-name">
          {t.account.signedInAs(account.name)}
        </p>
      </div>
      <SyncPanel />
      <PasskeyList />
      {otherSessions !== null ? (
        <div className="grid gap-2">
          <p className="text-body-sm text-fg-muted">{t.account.otherSessions(otherSessions)}</p>
          {otherSessions > 0 ? (
            <div>
              <Button variant="outline" size="sm" aria-disabled={busy !== null || undefined} onClick={() => void onSignOutOthers()}>
                {t.account.signOutOthers}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div>
        <Button variant="outline" size="sm" aria-disabled={busy !== null || undefined} onClick={() => void onSignOut()}>
          <LogOut {...ICON} />
          {t.account.signOut}
        </Button>
      </div>
    </>
  );
}

function SyncPanel() {
  const t = useT();
  const locale = useLocale();
  const { phase, lastSyncedAt } = useSyncStatus();
  return (
    <div className="grid gap-2">
      <h4 className="text-body-sm font-medium text-fg-default">{t.sync.title}</h4>
      <SyncStatusLabel className="text-body-sm text-fg-default" />
      <p className="text-body-sm text-fg-muted">
        {phase === "offline"
          ? t.sync.offlineDetail
          : lastSyncedAt
            ? t.sync.lastSynced(formatRelative(lastSyncedAt, locale))
            : t.sync.never}
      </p>
      <div>
        <Button
          variant="outline"
          size="sm"
          data-testid="sync-now"
          aria-disabled={phase === "syncing" || phase === "off" || phase === "blocked" || undefined}
          onClick={syncNow}
        >
          <RefreshCw {...ICON} />
          {t.sync.syncNow}
        </Button>
      </div>
    </div>
  );
}

function PasskeyList() {
  const t = useT();
  const locale = useLocale();
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(null);
  const { busy, run } = useAccountAction();

  const reload = useCallback(async () => setPasskeys(await listPasskeys()), []);

  useEffect(() => {
    let active = true;
    listPasskeys().then(
      (list) => active && setPasskeys(list),
      () => active && setPasskeys([]),
    );
    return () => {
      active = false;
    };
  }, []);

  const labelOf = (passkey: PasskeySummary) =>
    passkey.name ?? t.account.passkeyName(formatDate(passkey.createdAt.getTime(), locale));

  return (
    <div className="grid gap-2">
      <h4 className="text-body-sm font-medium text-fg-default">{t.account.passkeys}</h4>
      <p className="text-body-sm text-fg-muted">{t.account.passkeysDetail}</p>
      {passkeys?.length === 0 ? <p className="text-body-sm text-fg-muted">{t.account.noPasskeys}</p> : null}
      {passkeys && passkeys.length > 0 ? (
        <ul className="grid gap-1" data-testid="passkey-list">
          {passkeys.map((passkey) => (
            <li key={passkey.id} className="flex items-center justify-between gap-2 text-body-sm text-fg-default">
              <span className="flex items-center gap-2">
                <KeyRound {...ICON} className="text-fg-subtle" />
                {labelOf(passkey)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t.account.deletePasskey(labelOf(passkey))}
                aria-disabled={busy !== null || undefined}
                onClick={() =>
                  void run(
                    `delete-${passkey.id}`,
                    async () => {
                      await deletePasskey(passkey.id);
                      await reload();
                      toast({ title: t.account.passkeyDeleted, variant: "success" });
                    },
                    t.errors.title,
                  )
                }
              >
                <Trash2 {...ICON} />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button
          variant="outline"
          size="sm"
          aria-disabled={busy !== null || undefined}
          onClick={() =>
            void run(
              "add",
              async () => {
                await addPasskey();
                await reload();
                toast({ title: t.account.passkeyAdded, variant: "success" });
              },
              t.errors.title,
            )
          }
        >
          <Plus {...ICON} />
          {t.account.addPasskey}
        </Button>
      </div>
    </div>
  );
}
