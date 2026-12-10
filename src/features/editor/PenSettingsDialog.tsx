import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PenSettings } from "@/features/settings/PenSettings";

interface PenSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Solo los ajustes del lápiz: el diálogo de Ajustes completo ofrecería
 * "Restaurar backup" con un tablero abierto y su autoguardado en marcha.
 */
export function PenSettingsDialog({ open, onOpenChange }: PenSettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <div className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Ajustes del lápiz</DialogTitle>
            <DialogDescription>Se guardan solo en este dispositivo.</DialogDescription>
          </DialogHeader>
          <PenSettings />
        </div>
      </DialogContent>
    </Dialog>
  );
}
