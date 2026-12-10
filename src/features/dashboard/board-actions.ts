import { toast } from "@/components/ui/toast";
import { getMessages } from "@/i18n";
import { restoreBoard, trashBoard } from "@/lib/db/boards";
import type { Board } from "@/lib/db/types";

export function trashWithUndo(board: Board) {
  void trashBoard(board.id).then(() => {
    const t = getMessages();
    toast({
      title: t.boardMenu.trashed(board.title),
      action: { label: t.common.undo, onClick: () => void restoreBoard(board.id), altText: t.boardMenu.restoreFromTrash },
    });
  });
}
