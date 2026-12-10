import { Hash } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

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
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { LabelChip } from "@/components/ui/label-chip";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/components/ui/toast";
import { RenameBoardDialog } from "@/features/boards/RenameBoardDialog";
import { isBackupFile } from "@/features/dashboard/board-files";
import { useDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { importWithToasts } from "@/features/dashboard/import-actions";
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { errorMessage, getMessages, useT } from "@/i18n";
import { cn } from "@/lib/cn";
import { LABEL_COLORS, type LabelColor } from "@/lib/constants";
import { emptyTrash, moveBoardToFolder, purgeBoards, toggleBoardTag } from "@/lib/db/boards";
import { createFolder, deleteFolder, renameFolder } from "@/lib/db/folders";
import { createTag, deleteTag, updateTag } from "@/lib/db/tags";
import type { Board, Folder, Tag } from "@/lib/db/types";
import { isHexColor, normalizeHex } from "@/lib/labels/colors";

/** Un fallo de IndexedDB no debe cerrar el diálogo en silencio: se avisa con el motivo traducido. */
function reportFailure(error: unknown) {
  console.error(error);
  const t = getMessages();
  toast({ title: t.dialogs.actionFailed, description: errorMessage(error, t), variant: "error" });
}

export function DashboardDialogs() {
  const t = useT();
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
        title={dialog?.kind === "delete-folder" ? t.dialogs.deleteFolder(dialog.folder.name) : ""}
        description={t.dialogs.deleteFolderDetail}
        confirm={t.dialogs.deleteFolderConfirm}
        onConfirm={() => (dialog?.kind === "delete-folder" ? deleteFolder(dialog.folder.id) : undefined)}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete-tag"}
        onOpenChange={onOpenChange}
        title={dialog?.kind === "delete-tag" ? t.dialogs.deleteTag(dialog.tag.name) : ""}
        description={t.dialogs.deleteTagDetail}
        confirm={t.dialogs.deleteTagConfirm}
        onConfirm={() => (dialog?.kind === "delete-tag" ? deleteTag(dialog.tag.id) : undefined)}
      />
      <ConfirmDialog
        open={dialog?.kind === "purge"}
        onOpenChange={onOpenChange}
        title={
          dialog?.kind === "purge" && dialog.boards.length === 1
            ? t.dialogs.purgeOne(dialog.boards[0].title)
            : t.dialogs.purgeMany
        }
        description={t.dialogs.purgeDetail}
        confirm={t.dialogs.purgeConfirm}
        onConfirm={() => (dialog?.kind === "purge" ? purgeBoards(dialog.boards.map((b) => b.id)) : undefined)}
      />
      <ConfirmDialog
        open={dialog?.kind === "empty-trash"}
        onOpenChange={onOpenChange}
        title={t.dialogs.emptyTrash}
        description={dialog?.kind === "empty-trash" ? t.dialogs.emptyTrashDetail(dialog.count) : ""}
        confirm={t.dialogs.emptyTrashConfirm}
        onConfirm={async () => {
          const count = await emptyTrash();
          toast({ title: getMessages().dialogs.trashEmptied(count), variant: "success" });
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === "restore-backup"}
        onOpenChange={onOpenChange}
        destructive={false}
        title={t.dialogs.restoreBackup}
        description={
          dialog?.kind === "restore-backup"
            ? t.dialogs.restoreBackupDetail(dialog.files.filter(isBackupFile).map((file) => file.name))
            : ""
        }
        confirm={t.dialogs.restoreBackupConfirm}
        onConfirm={() => (dialog?.kind === "restore-backup" ? importWithToasts(dialog.files, dialog.folderId) : undefined)}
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
  destructive = true,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirm: string;
  destructive?: boolean;
  onConfirm: () => unknown;
}) {
  const t = useT();

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "danger" : "primary"}
            onClick={() => void Promise.resolve().then(onConfirm).catch(reportFailure)}
          >
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Envío común de los formularios: valida al enviar (el botón nunca queda deshabilitado sin explicar
 * por qué), lleva el foco al primer campo inválido y avisa si la escritura falla.
 */
function useFormSubmit(save: () => Promise<unknown>, onDone: () => void) {
  const [pending, setPending] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>, invalid: HTMLElement | null) => {
    event.preventDefault();
    if (invalid) {
      invalid.focus();
      return;
    }
    if (pending) return;
    setPending(true);
    save()
      .then(onDone)
      .catch(reportFailure)
      .finally(() => setPending(false));
  };
  return { pending, submit };
}

function FolderForm({ folder, assignTo, onDone }: { folder?: Folder; assignTo?: Board; onDone: () => void }) {
  const t = useT();
  const copy = t.dialogs.folder;
  const [name, setName] = useState(folder?.name ?? "");
  const [showErrors, setShowErrors] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const nameError = showErrors && !name.trim() ? t.dialogs.nameRequired : undefined;

  const { pending, submit } = useFormSubmit(async () => {
    if (folder) {
      await renameFolder(folder.id, name);
      return;
    }
    const created = await createFolder(name);
    if (created && assignTo) await moveBoardToFolder(assignTo.id, created.id);
  }, onDone);

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        setShowErrors(true);
        submit(event, name.trim() ? null : nameInput.current);
      }}
    >
      <DialogHeader>
        <DialogTitle>{folder ? copy.rename : copy.new}</DialogTitle>
        <DialogDescription>{assignTo ? copy.assign(assignTo.title) : copy.detail}</DialogDescription>
      </DialogHeader>
      <Field label={copy.name} error={nameError}>
        {(control) => (
          <Input
            {...control}
            ref={nameInput}
            placeholder={copy.placeholder}
            autoFocus
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t.common.cancel}
        </Button>
        <Button type="submit" aria-disabled={pending || undefined}>
          {folder ? t.common.save : copy.create}
        </Button>
      </DialogFooter>
    </form>
  );
}

const CUSTOM = "custom";
/** Ejemplo de formato, igual en todos los idiomas. */
const HEX_PLACEHOLDER = "#7c3aed";
type ColorChoice = LabelColor | typeof CUSTOM;

function TagForm({ tag, assignTo, onDone }: { tag?: Tag; assignTo?: Board; onDone: () => void }) {
  const t = useT();
  const copy = t.dialogs.tag;
  const initialHex = tag && isHexColor(tag.color) ? tag.color : "";
  const [name, setName] = useState(tag?.name ?? "");
  const [choice, setChoice] = useState<ColorChoice>(
    initialHex ? CUSTOM : ((tag?.color as LabelColor | undefined) ?? "purple"),
  );
  const [hex, setHex] = useState(initialHex);
  const [showErrors, setShowErrors] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const hexInput = useRef<HTMLInputElement>(null);

  const customHex = normalizeHex(hex);
  const color = choice === CUSTOM ? customHex : choice;
  const nameError = showErrors && !name.trim() ? t.dialogs.nameRequired : undefined;
  const hexError = showErrors && choice === CUSTOM && !customHex ? copy.invalidHex : undefined;

  const { pending, submit } = useFormSubmit(async () => {
    if (!color) return;
    if (tag) {
      await updateTag(tag.id, { name, color });
      return;
    }
    const created = await createTag(name, color);
    if (created && assignTo) await toggleBoardTag(assignTo.id, created.id);
  }, onDone);

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        setShowErrors(true);
        const invalid = !name.trim() ? nameInput.current : !color ? hexInput.current : null;
        submit(event, invalid);
      }}
    >
      <DialogHeader>
        <DialogTitle>{tag ? copy.edit : copy.new}</DialogTitle>
        <DialogDescription>{assignTo ? copy.assign(assignTo.title) : copy.detail}</DialogDescription>
      </DialogHeader>
      <Field label={copy.name} error={nameError}>
        {(control) => (
          <Input
            {...control}
            ref={nameInput}
            placeholder={copy.placeholder}
            autoFocus
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-body-sm font-medium text-fg-default">{copy.color}</legend>
        <RadioGroup
          value={choice}
          onValueChange={(value) => {
            setChoice(value as ColorChoice);
            if (value === CUSTOM && !customHex) hexInput.current?.focus();
          }}
          aria-label={copy.color}
          className="flex flex-wrap gap-2"
        >
          {LABEL_COLORS.map((key) => (
            <RadioGroupItem key={key} value={key} aria-label={t.labels.colors[key]} className={swatchClass}>
              <LabelChip color={key} size="chip" decorative className="size-7 min-w-0 px-0" />
            </RadioGroupItem>
          ))}
          <RadioGroupItem value={CUSTOM} aria-label={copy.custom} className={swatchClass}>
            {customHex ? (
              <LabelChip color={customHex} size="chip" decorative className="size-7 min-w-0 px-0" />
            ) : (
              <span className="grid size-7 place-items-center rounded-full border border-dashed border-border-control text-fg-muted">
                <Hash size={14} strokeWidth={1.75} aria-hidden />
              </span>
            )}
          </RadioGroupItem>
        </RadioGroup>
        <Field label={copy.customHex} description={copy.hexHint} error={hexError}>
          {(control) => (
            <Input
              {...control}
              ref={hexInput}
              placeholder={HEX_PLACEHOLDER}
              autoComplete="off"
              spellCheck={false}
              className="max-w-44 font-mono"
              value={hex}
              onChange={(event) => {
                setHex(event.target.value);
                if (normalizeHex(event.target.value)) setChoice(CUSTOM);
              }}
            />
          )}
        </Field>
      </fieldset>

      <div className="flex items-center gap-2" aria-hidden>
        {color ? <LabelChip color={color} name={name.trim() || copy.preview} /> : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t.common.cancel}
        </Button>
        <Button type="submit" aria-disabled={pending || undefined}>
          {tag ? t.common.save : copy.create}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** El anillo de la opción elegida es la marca no cromática del estado (la muestra ya es color). */
const swatchClass = cn(
  "size-9 rounded-full",
  "data-[state=checked]:ring-2 data-[state=checked]:ring-accent-bright data-[state=checked]:ring-offset-2 data-[state=checked]:ring-offset-bg-elevated",
);
