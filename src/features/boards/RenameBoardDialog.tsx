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
import { Input } from "@/components/ui/input";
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
  const [value, setValue] = useState(title);

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void renameBoard(boardId, value).then(onDone);
      }}
    >
      <DialogHeader>
        <DialogTitle>Renombrar tablero</DialogTitle>
        <DialogDescription>El nombre también se usa al exportar.</DialogDescription>
      </DialogHeader>
      <Input
        aria-label="Nombre del tablero"
        autoFocus
        value={value}
        maxLength={200}
        onChange={(event) => setValue(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
      />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit">Guardar</Button>
      </DialogFooter>
    </form>
  );
}
