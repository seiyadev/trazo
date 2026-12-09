import {
  ArchiveRestore,
  Copy,
  Download,
  ExternalLink,
  FolderInput,
  FolderPlus,
  Pencil,
  Star,
  StarOff,
  Tag as TagIcon,
  Trash2,
} from "lucide-react";
import type * as React from "react";
import { useNavigate } from "react-router";

import {
  ContextMenuCheckboxItem,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { LabelChip } from "@/components/ui/label-chip";
import { toast } from "@/components/ui/toast";
import { exportBoardFile, exportBoardImage } from "@/features/dashboard/board-files";
import { trashWithUndo } from "@/features/dashboard/board-actions";
import { openDashboardDialog } from "@/features/dashboard/dashboard-dialog-store";
import { duplicateBoard, moveBoardToFolder, restoreBoard, setFavorite, toggleBoardTag } from "@/lib/db/boards";
import type { Board, Folder, Tag } from "@/lib/db/types";

/** El menú desplegable (botón ⋯) y el menú contextual (clic derecho / pulsación larga) comparten los mismos ítems. */
const DROPDOWN = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent,
  CheckboxItem: DropdownMenuCheckboxItem,
  RadioGroup: DropdownMenuRadioGroup,
  RadioItem: DropdownMenuRadioItem,
};

type MenuKit = typeof DROPDOWN;

// Las partes de Radix ContextMenu reciben las mismas props que sus equivalentes de DropdownMenu.
const CONTEXT = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent,
  CheckboxItem: ContextMenuCheckboxItem,
  RadioGroup: ContextMenuRadioGroup,
  RadioItem: ContextMenuRadioItem,
} as unknown as MenuKit;

const NO_FOLDER_VALUE = "__none__";
const icon = (Icon: React.ComponentType<{ size?: number; strokeWidth?: number }>) => (
  <Icon size={16} strokeWidth={1.75} />
);

async function run(task: () => Promise<unknown>, failure: string) {
  try {
    await task();
  } catch (error) {
    toast({
      title: failure,
      description: error instanceof Error ? error.message : undefined,
      variant: "error",
    });
  }
}

interface BoardMenuItemsProps {
  kind: "dropdown" | "context";
  board: Board;
  folders: readonly Folder[];
  tags: readonly Tag[];
}

export function BoardMenuItems({ kind, board, folders, tags }: BoardMenuItemsProps) {
  const M = kind === "dropdown" ? DROPDOWN : CONTEXT;
  const navigate = useNavigate();

  if (board.deletedAt !== null) {
    return (
      <>
        <M.Item onSelect={() => void restoreBoard(board.id)}>
          {icon(ArchiveRestore)}
          Restaurar
        </M.Item>
        <M.Separator />
        <M.Item variant="danger" onSelect={() => openDashboardDialog({ kind: "purge", boards: [board] })}>
          {icon(Trash2)}
          Eliminar para siempre…
        </M.Item>
      </>
    );
  }

  const favorite = board.favoritedAt !== null;

  return (
    <>
      <M.Item onSelect={() => navigate(`/b/${board.id}`)}>
        {icon(ExternalLink)}
        Abrir
      </M.Item>
      <M.Item onSelect={() => openDashboardDialog({ kind: "rename", board })}>
        {icon(Pencil)}
        Renombrar…
      </M.Item>
      <M.Item onSelect={() => void setFavorite(board.id, !favorite)}>
        {icon(favorite ? StarOff : Star)}
        {favorite ? "Quitar de favoritos" : "Añadir a favoritos"}
      </M.Item>
      <M.Item
        onSelect={() =>
          void run(async () => {
            const copy = await duplicateBoard(board.id);
            if (copy) toast({ title: `Creado “${copy.title}”` });
          }, "No se pudo duplicar")
        }
      >
        {icon(Copy)}
        Duplicar
      </M.Item>
      <M.Separator />
      <M.Sub>
        <M.SubTrigger>
          {icon(FolderInput)}
          Mover a carpeta
        </M.SubTrigger>
        <M.SubContent>
          <M.RadioGroup
            value={board.folderId ?? NO_FOLDER_VALUE}
            onValueChange={(value) => void moveBoardToFolder(board.id, value === NO_FOLDER_VALUE ? null : value)}
          >
            <M.RadioItem value={NO_FOLDER_VALUE}>Sin carpeta</M.RadioItem>
            {folders.map((folder) => (
              <M.RadioItem key={folder.id} value={folder.id}>
                {folder.name}
              </M.RadioItem>
            ))}
          </M.RadioGroup>
          <M.Separator />
          <M.Item onSelect={() => openDashboardDialog({ kind: "folder", assignTo: board })}>
            {icon(FolderPlus)}
            Nueva carpeta…
          </M.Item>
        </M.SubContent>
      </M.Sub>
      <M.Sub>
        <M.SubTrigger>
          {icon(TagIcon)}
          Etiquetas
        </M.SubTrigger>
        <M.SubContent>
          {tags.map((tag) => (
            <M.CheckboxItem
              key={tag.id}
              checked={board.tagIds.includes(tag.id)}
              onCheckedChange={() => void toggleBoardTag(board.id, tag.id)}
              // Mantiene el menú abierto para alternar varias etiquetas.
              onSelect={(event: Event) => event.preventDefault()}
            >
              <LabelChip color={tag.color} size="bar" className="w-4" />
              {tag.name}
            </M.CheckboxItem>
          ))}
          {tags.length ? <M.Separator /> : null}
          <M.Item onSelect={() => openDashboardDialog({ kind: "tag", assignTo: board })}>
            {icon(TagIcon)}
            Nueva etiqueta…
          </M.Item>
        </M.SubContent>
      </M.Sub>
      <M.Sub>
        <M.SubTrigger>
          {icon(Download)}
          Exportar
        </M.SubTrigger>
        <M.SubContent>
          <M.Item onSelect={() => void run(() => exportBoardFile(board), "No se pudo exportar")}>
            Archivo .excalidraw
          </M.Item>
          <M.Item onSelect={() => void run(() => exportBoardImage(board, "png"), "No se pudo exportar")}>
            Imagen PNG
          </M.Item>
          <M.Item onSelect={() => void run(() => exportBoardImage(board, "svg"), "No se pudo exportar")}>
            Imagen SVG
          </M.Item>
        </M.SubContent>
      </M.Sub>
      <M.Separator />
      <M.Item variant="danger" onSelect={() => trashWithUndo(board)}>
        {icon(Trash2)}
        Mover a la papelera
      </M.Item>
    </>
  );
}
