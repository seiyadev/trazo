import { useEffect } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router";

import { Button } from "@/components/ui/button";
import { errorMessage, useT } from "@/i18n";

/**
 * Último recurso ante un error de renderizado (p. ej. IndexedDB no disponible). Explica qué hacer
 * en el idioma del usuario y ofrece recargar: en la app instalada no hay botón del navegador, y un
 * enlace interno volvería a la misma ruta que acaba de fallar.
 */
export function RouteError() {
  const t = useT();
  const error = useRouteError();
  const message = isRouteErrorResponse(error) && error.status === 404 ? t.notFound.detail : errorMessage(error, t);

  useEffect(() => {
    console.error(error);
    document.title = t.common.pageTitle(t.errors.title);
  }, [error, t]);

  return (
    <main className="grid h-full place-content-center gap-4 p-6 text-center">
      <h1 className="font-display text-heading-lg">{t.errors.title}</h1>
      <p role="alert" className="max-w-md text-body text-fg-muted">
        {message}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => window.location.reload()}>{t.common.reload}</Button>
        <Button asChild variant="outline">
          {/* Navegación completa: reinicia el estado que causó el error. */}
          <a href="/">{t.common.backToBoards}</a>
        </Button>
      </div>
    </main>
  );
}
