import { toast } from "@/components/ui/toast";
import { restoreBoard, trashBoard } from "@/lib/db/boards";
import type { Board } from "@/lib/db/types";

export function trashWithUndo(board: Board) {
  void trashBoard(board.id).then(() =>
    toast({
      title: `“${board.title}” está en la papelera`,
      action: { label: "Deshacer", onClick: () => void restoreBoard(board.id), altText: "Restaurar desde la papelera" },
    }),
  );
}
