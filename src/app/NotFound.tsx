import { Link } from "react-router";

import { Button } from "@/components/ui/button";

export function NotFound({ message = "Esta página no existe." }: { message?: string }) {
  return (
    <main className="grid h-full place-content-center gap-4 p-6 text-center">
      <h1 className="font-display text-heading">No encontrado</h1>
      <p className="text-body text-fg-muted">{message}</p>
      <div>
        <Button asChild variant="outline">
          <Link to="/">Volver a los tableros</Link>
        </Button>
      </div>
    </main>
  );
}
