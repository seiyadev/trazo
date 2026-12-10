import * as React from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/cn";
import { toggleVariants } from "@/components/ui/toggle";

type ToggleGroupStyle = VariantProps<typeof toggleVariants>;

const ToggleGroupContext = React.createContext<ToggleGroupStyle>({
  variant: "default",
  size: "md",
});

function ToggleGroup({
  className,
  variant,
  size,
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> & ToggleGroupStyle) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      // Radix da rol "radio" a los ítems de selección única pero deja la raíz sin rol: sin
      // radiogroup, su aria-label no se expone y los lectores no agrupan las opciones.
      role={props.type === "single" ? "radiogroup" : "group"}
      data-variant={variant ?? "default"}
      data-size={size ?? "md"}
      className={cn(
        "inline-flex w-fit items-center gap-1 data-[orientation=vertical]:flex-col",
        className,
      )}
      {...props}
    >
      <ToggleGroupContext value={{ variant, size }}>{children}</ToggleGroupContext>
    </ToggleGroupPrimitive.Root>
  );
}

function ToggleGroupItem({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> & ToggleGroupStyle) {
  const group = React.use(ToggleGroupContext);
  const resolvedVariant = variant ?? group.variant;
  const resolvedSize = size ?? group.size;

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={resolvedVariant ?? "default"}
      data-size={resolvedSize ?? "md"}
      className={cn(toggleVariants({ variant: resolvedVariant, size: resolvedSize }), className)}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
