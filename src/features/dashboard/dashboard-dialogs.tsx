import { useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { LabelChip } from "@/components/ui/label-chip";
import { toast } from "@/components/ui/toast";
import { RenameBoardDialog } from "@/features/boards/RenameBoardDialog";
import { useDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { cn } from "@/lib/cn";
import { LABEL_COLORS } from "@/lib/constants";
import { emptyTrash, moveBoardToFolder, purgeBoards, toggleBoardTag } from "@/lib/db/boards";
import { createFolder, deleteFolder, renameFolder } from "@/lib/db/folders";
import { createTag, deleteTag, updateTag } from "@/lib/db/tags";
import type { Board, Folder, Tag } from "@/lib/db/types";
import { normalizeHex, type LabelColorValue } from "@/lib/labels/colors";

export function DashboardDialogs() {
  const dialog = useDashboardDialog((state) => state.dialog);
  const close = useDashboardDialog((state) => state.close);
  const onOpenChange = (open: boolean) => {
    if (!open) close();
  };

  return (
    <>
      <RenameBoardDialog
        boardId={dialog?.kind === "rename" ? dialog.board.id : ""}
        title={dialog?.kind === "rename" ? dialog.board.title : ""}
        open={dialog?.kind === "rename"}
        onOpenChange={onOpenChange}
      />
      <Dialog open={dialog?.kind === "folder"} onOpenChange={onOpenChange}>
        <DialogContent size="sm">
          {dialog?.kind === "folder" ? <FolderForm {...dialog} onDone={close} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={dialog?.kind === "tag"} onOpenChange={onOpenChange}>
        <DialogContent size="sm">
          {dialog?.kind === "tag" ? <TagForm {...dialog} onDone={close} /> : null}
        </DialogContent>
      </Dialog>
      <SettingsDialog open={dialog?.kind === "settings"} onOpenChange={onOpenChange} />
      <ConfirmDialog
        open={dialog?.kind === "delete-folder"}
        onOpenChange={onOpenChange}
        title={dialog?.kind === "delete-folder" ? `¿Eliminar la carpeta “${dialog.folder.name}”?` : ""}
        description="Sus tableros no se borran: pasan a “Sin carpeta”."
        confirm="Eliminar carpeta"
        onConfirm={() => (dialog?.kind === "delete-folder" ? deleteFolder(dialog.folder.id) : undefined)}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete-tag"}
        onOpenChange={onOpenChange}
        title={dialog?.kind === "delete-tag" ? `¿Eliminar la etiqueta “${dialog.tag.name}”?` : ""}
        description="Se quitará de todos los tableros que la usan."
        confirm="Eliminar etiqueta"
        onConfirm={() => (dialog?.kind === "delete-tag" ? deleteTag(dialog.tag.id) : undefined)}
      />
      <ConfirmDialog
        open={dialog?.kind === "purge"}
        onOpenChange={onOpenChange}
        title={
          dialog?.kind === "purge" && dialog.boards.length === 1
            ? `¿Eliminar “${dialog.boards[0].title}” para siempre?`
            : "¿Eliminar para siempre?"
        }
        description="No se puede deshacer. Si lo necesitas después, solo podrás recuperarlo desde un backup."
        confirm="Eliminar para siempre"
        onConfirm={() => (dialog?.kind === "purge" ? purgeBoards(dialog.boards.map((b) => b.id)) : undefined)}
      />
      <ConfirmDialog
        open={dialog?.kind === "empty-trash"}
        onOpenChange={onOpenChange}
        title="¿Vaciar la papelera?"
        description={
          dialog?.kind === "empty-trash"
            ? `Se eliminarán ${dialog.count} ${dialog.count === 1 ? "tablero" : "tableros"} para siempre. No se puede deshacer.`
            : ""
        }
        confirm="Vaciar papelera"
        onConfirm={async () => {
          const count = await emptyTrash();
          toast({ title: `Papelera vaciada (${count})` });
        }}
      />
    </>
  );
}

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirm,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirm: string;
  onConfirm: () => unknown;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="danger" onClick={() => void onConfirm()}>
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function FolderForm({ folder, assignTo, onDone }: { folder?: Folder; assignTo?: Board; onDone: () => void }) {
  const [name, setName] = useState(folder?.name ?? "");

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void (async () => {
          if (folder) {
            await renameFolder(folder.id, name);
          } else {
            const created = await createFolder(name);
            if (created && assignTo) await moveBoardToFolder(assignTo.id, created.id);
          }
          onDone();
        })();
      }}
    >
      <DialogHeader>
        <DialogTitle>{folder ? "Renombrar carpeta" : "Nueva carpeta"}</DialogTitle>
        {assignTo ? <DialogDescription>Se moverá “{assignTo.title}” a la carpeta nueva.</DialogDescription> : null}
      </DialogHeader>
      <Input
        aria-label="Nombre de la carpeta"
        placeholder="Por ejemplo: Clientes"
        autoFocus
        maxLength={80}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!name.trim()}>
          {folder ? "Guardar" : "Crear carpeta"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function TagForm({ tag, assignTo, onDone }: { tag?: Tag; assignTo?: Board; onDone: () => void }) {
  const [name, setName] = useState(tag?.name ?? "");
  const [color, setColor] = useState<LabelColorValue>(tag?.color ?? "purple");
  const [hex, setHex] = useState(tag && tag.color.startsWith("#") ? tag.color : "");
  const customHex = normalizeHex(hex);

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void (async () => {
          if (tag) {
            await updateTag(tag.id, { name, color });
          } else {
            const created = await createTag(name, color);
            if (created && assignTo) await toggleBoardTag(assignTo.id, created.id);
          }
          onDone();
        })();
      }}
    >
      <DialogHeader>
        <DialogTitle>{tag ? "Editar etiqueta" : "Nueva etiqueta"}</DialogTitle>
        {assignTo ? <DialogDescription>Se añadirá a “{assignTo.title}”.</DialogDescription> : null}
      </DialogHeader>
      <Input
        aria-label="Nombre de la etiqueta"
        placeholder="Por ejemplo: Ideas"
        autoFocus
        maxLength={40}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-mono text-mono-sm text-fg-subtle uppercase">Color</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color de la etiqueta">
          {LABEL_COLORS.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={color === key}
              onClick={() => setColor(key)}
              className={cn(
                "relative grid size-9 cursor-pointer place-items-center rounded-md",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-bright",
                color === key && "ring-2 ring-accent-bright ring-offset-2 ring-offset-bg-elevated",
                "pointer-coarse:after:absolute pointer-coarse:after:-inset-1",
              )}
            >
              <LabelChip color={key} size="chip" className="size-7 min-w-0 px-0" />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Input
            aria-label="Color personalizado (hex)"
            placeholder="#7c3aed"
            className="h-9 max-w-36 font-mono text-mono"
            value={hex}
            onChange={(event) => {
              setHex(event.target.value);
              const normalized = normalizeHex(event.target.value);
              if (normalized) setColor(normalized);
            }}
          />
          {customHex ? <LabelChip color={customHex} name={name || "Muestra"} /> : null}
        </div>
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!name.trim()}>
          {tag ? "Guardar" : "Crear etiqueta"}
        </Button>
      </DialogFooter>
    </form>
  );
}
