import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PenSettings } from "@/features/settings/PenSettings";
import { useT } from "@/i18n";

interface PenSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Solo los ajustes del lápiz: el diálogo de Ajustes completo ofrecería
 * "Restaurar respaldo" con un tablero abierto y su autoguardado en marcha.
 */
export function PenSettingsDialog({ open, onOpenChange }: PenSettingsDialogProps) {
  const t = useT();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <div className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t.pen.title}</DialogTitle>
            <DialogDescription>{t.pen.detail}</DialogDescription>
          </DialogHeader>
          <PenSettings />
        </div>
      </DialogContent>
    </Dialog>
  );
}
