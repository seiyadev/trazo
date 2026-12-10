import { useEffect } from "react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";

export function NotFound({ message }: { message?: string }) {
  const t = useT();

  useEffect(() => {
    document.title = t.common.pageTitle(t.notFound.title);
  }, [t]);

  return (
    <main className="grid h-full place-content-center gap-4 p-6 text-center">
      <h1 className="font-display text-heading-lg">{t.notFound.title}</h1>
      <p className="text-body text-fg-muted">{message ?? t.notFound.detail}</p>
      <div>
        <Button asChild variant="outline">
          <Link to="/">{t.common.backToBoards}</Link>
        </Button>
      </div>
    </main>
  );
}
