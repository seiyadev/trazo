import * as React from "react";

import { cn } from "@/lib/cn";

/** Props que el control recibe de `Field` para quedar ligado a su etiqueta, ayuda y error. */
type FieldControlProps = {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
};

type FieldProps = {
  label: React.ReactNode;
  /** Texto de ayuda permanente bajo el control. */
  description?: React.ReactNode;
  /** Mensaje de validación: marca el control como inválido y se anuncia con él. */
  error?: React.ReactNode;
  /** La etiqueta solo para lectores de pantalla (el contexto visual ya la da). */
  hideLabel?: boolean;
  className?: string;
  children: (control: FieldControlProps) => React.ReactNode;
};

/** Etiqueta + control + ayuda + error, con `aria-describedby` y `aria-invalid` cableados (WCAG 3.3.1, 3.3.2). */
function Field({ label, description, error, hideLabel = false, className, children }: FieldProps) {
  const id = React.useId();
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, descriptionId].filter(Boolean).join(" ") || undefined;

  return (
    <div data-slot="field" className={cn("grid gap-2", className)}>
      <label htmlFor={id} className={cn("text-body-sm font-medium text-fg-default", hideLabel && "sr-only")}>
        {label}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error ? (
        <p id={errorId} data-slot="field-error" className="text-caption text-error">
          {error}
        </p>
      ) : null}
      {description ? (
        <p id={descriptionId} data-slot="field-description" className="text-caption text-fg-muted">
          {description}
        </p>
      ) : null}
    </div>
  );
}

export { Field, type FieldControlProps };
