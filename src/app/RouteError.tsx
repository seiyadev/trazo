import { isRouteErrorResponse, Link, useRouteError } from "react-router";

import { Button } from "@/components/ui/button";

export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : "Error desconocido";

  return (
    <main className="grid h-full place-content-center gap-4 p-6 text-center">
      <h1 className="font-display text-heading">Algo salió mal</h1>
      <p className="max-w-md font-mono text-mono text-fg-muted">{message}</p>
      <div>
        <Button asChild variant="outline">
          <Link to="/">Volver a los tableros</Link>
        </Button>
      </div>
    </main>
  );
}
