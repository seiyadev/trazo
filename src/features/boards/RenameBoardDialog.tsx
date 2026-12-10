import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { errorMessage, useT } from "@/i18n";
import { renameBoard } from "@/lib/db/boards";

interface RenameBoardDialogProps {
  boardId: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RenameBoardDialog({ boardId, title, open, onOpenChange }: RenameBoardDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        {/* Se remonta en cada apertura para que el campo parta del título actual. */}
        {open ? <RenameForm boardId={boardId} title={title} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({ boardId, title, onDone }: { boardId: string; title: string; onDone: () => void }) {
  const t = useT();
  const [value, setValue] = useState(title);

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        // Un nombre vacío no es un error: el tablero vuelve al título por defecto.
        renameBoard(boardId, value)
          .then(onDone)
          .catch((error: unknown) =>
            toast({ title: t.dialogs.actionFailed, description: errorMessage(error, t), variant: "error" }),
          );
      }}
    >
      <DialogHeader>
        <DialogTitle>{t.renameBoard.title}</DialogTitle>
        <DialogDescription>{t.renameBoard.detail}</DialogDescription>
      </DialogHeader>
      <Field label={t.renameBoard.name}>
        {(control) => (
          <Input
            {...control}
            autoFocus
            value={value}
            maxLength={200}
            onChange={(event) => setValue(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
          />
        )}
      </Field>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t.common.cancel}
        </Button>
        <Button type="submit">{t.common.save}</Button>
      </DialogFooter>
    </form>
  );
}
