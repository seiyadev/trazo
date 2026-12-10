import { useAccount } from "@/features/account/account-store";
import { AccountAvatar } from "@/features/account/AccountAvatar";
import { SyncStatusLabel } from "@/features/account/SyncStatusLabel";
import { useT } from "@/i18n";

const AVATAR_SIZE = 18;

/** Fila de cuenta al pie de la barra lateral: muestra el estado y abre Ajustes. */
export function AccountRow({ className, onOpen }: { className: string; onOpen: () => void }) {
  const t = useT();
  const status = useAccount((state) => state.status);
  const account = useAccount((state) => state.account);

  const label =
    status === "signed-in" && account
      ? account.name
      : status === "unreachable"
        ? t.account.row.unreachable
        : status === "signed-out"
          ? t.account.row.signedOut
          : t.account.row.checking;

  return (
    <button type="button" className={className} onClick={onOpen} data-testid="account-row">
      <AccountAvatar account={status === "signed-in" ? account : null} size={AVATAR_SIZE} />
      <span className="grid min-w-0 text-left">
        <span className="truncate">{label}</span>
        {account && status !== "checking" ? <SyncStatusLabel className="text-caption text-fg-muted" size={12} /> : null}
      </span>
    </button>
  );
}
