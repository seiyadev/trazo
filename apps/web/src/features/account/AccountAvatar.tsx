import type { Account } from "@trazo/shared";
import { UserRound } from "lucide-react";
import { useState } from "react";

/** Avatar decorativo (el nombre siempre va en texto al lado); sin red cae a un ícono. */
export function AccountAvatar({ account, size }: { account: Account | null; size: number }) {
  const [failed, setFailed] = useState(false);
  if (!account?.image || failed) {
    return (
      <span
        aria-hidden
        className="grid shrink-0 place-items-center rounded-full bg-surface-2 text-fg-subtle"
        style={{ width: size, height: size }}
      >
        <UserRound size={Math.round(size * 0.55)} strokeWidth={1.75} />
      </span>
    );
  }
  return (
    <img
      src={account.image}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className="shrink-0 rounded-full"
      onError={() => setFailed(true)}
    />
  );
}
