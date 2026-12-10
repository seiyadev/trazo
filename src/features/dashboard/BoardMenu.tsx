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
import { errorMessage, getMessages, useT } from "@/i18n";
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
    toast({ title: failure, description: errorMessage(error, getMessages()), variant: "error" });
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
  const t = useT();
  const m = t.boardMenu;

  if (board.deletedAt !== null) {
    return (
      <>
        <M.Item onSelect={() => void restoreBoard(board.id)}>
          {icon(ArchiveRestore)}
          {m.restore}
        </M.Item>
        <M.Separator />
        <M.Item variant="danger" onSelect={() => openDashboardDialog({ kind: "purge", boards: [board] })}>
          {icon(Trash2)}
          {m.purge}
        </M.Item>
      </>
    );
  }

  const favorite = board.favoritedAt !== null;

  return (
    <>
      <M.Item onSelect={() => navigate(`/b/${board.id}`)}>
        {icon(ExternalLink)}
        {m.open}
      </M.Item>
      <M.Item onSelect={() => openDashboardDialog({ kind: "rename", board })}>
        {icon(Pencil)}
        {m.rename}
      </M.Item>
      <M.Item onSelect={() => void setFavorite(board.id, !favorite)}>
        {icon(favorite ? StarOff : Star)}
        {favorite ? m.removeFavorite : m.addFavorite}
      </M.Item>
      <M.Item
        onSelect={() =>
          void run(async () => {
            const copy = await duplicateBoard(board.id);
            if (copy) toast({ title: m.duplicated(copy.title), variant: "success" });
          }, m.duplicateFailed)
        }
      >
        {icon(Copy)}
        {m.duplicate}
      </M.Item>
      <M.Separator />
      <M.Sub>
        <M.SubTrigger>
          {icon(FolderInput)}
          {m.moveToFolder}
        </M.SubTrigger>
        <M.SubContent>
          <M.RadioGroup
            value={board.folderId ?? NO_FOLDER_VALUE}
            onValueChange={(value) => void moveBoardToFolder(board.id, value === NO_FOLDER_VALUE ? null : value)}
          >
            <M.RadioItem value={NO_FOLDER_VALUE}>{t.dashboard.views.noFolder}</M.RadioItem>
            {folders.map((folder) => (
              <M.RadioItem key={folder.id} value={folder.id}>
                {folder.name}
              </M.RadioItem>
            ))}
          </M.RadioGroup>
          <M.Separator />
          <M.Item onSelect={() => openDashboardDialog({ kind: "folder", assignTo: board })}>
            {icon(FolderPlus)}
            {m.newFolder}
          </M.Item>
        </M.SubContent>
      </M.Sub>
      <M.Sub>
        <M.SubTrigger>
          {icon(TagIcon)}
          {m.tags}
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
              <LabelChip color={tag.color} size="bar" decorative className="w-4" />
              {tag.name}
            </M.CheckboxItem>
          ))}
          {tags.length ? <M.Separator /> : null}
          <M.Item onSelect={() => openDashboardDialog({ kind: "tag", assignTo: board })}>
            {icon(TagIcon)}
            {m.newTag}
          </M.Item>
        </M.SubContent>
      </M.Sub>
      <M.Sub>
        <M.SubTrigger>
          {icon(Download)}
          {m.export}
        </M.SubTrigger>
        <M.SubContent>
          <M.Item onSelect={() => void run(() => exportBoardFile(board), m.exportFailed)}>{m.exportFile}</M.Item>
          <M.Item onSelect={() => void run(() => exportBoardImage(board, "png"), m.exportFailed)}>
            {m.exportPng}
          </M.Item>
          <M.Item onSelect={() => void run(() => exportBoardImage(board, "svg"), m.exportFailed)}>
            {m.exportSvg}
          </M.Item>
        </M.SubContent>
      </M.Sub>
      <M.Separator />
      <M.Item variant="danger" onSelect={() => trashWithUndo(board)}>
        {icon(Trash2)}
        {m.trash}
      </M.Item>
    </>
  );
}
