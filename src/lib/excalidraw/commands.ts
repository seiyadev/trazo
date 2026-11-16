import type { ExcalidrawImperativeAPI, ToolType } from "@/lib/excalidraw/types";

type SwitchableTool = Exclude<ToolType, "image">;

/**
 * App-level editor commands. Menu items use them today; a future native iPad
 * shell can bridge Apple Pencil double-tap/squeeze (UIPencilInteraction) here,
 * since Safari does not expose those gestures to the web.
 */
export function createEditorCommands(api: ExcalidrawImperativeAPI) {
  let toolBeforeEraser: SwitchableTool = "freedraw";

  return {
    setTool(type: SwitchableTool) {
      api.setActiveTool({ type });
    },
    /** Pencil-style "switch to eraser and back". */
    toggleEraser() {
      const current = api.getAppState().activeTool.type;
      if (current === "eraser") {
        api.setActiveTool({ type: toolBeforeEraser });
        return;
      }
      if (current !== "custom" && current !== "image") toolBeforeEraser = current;
      api.setActiveTool({ type: "eraser" });
    },
    /** In pen mode fingers pan/zoom and only the pen draws. */
    togglePenMode(): boolean {
      const next = !api.getAppState().penMode;
      api.updateScene({ appState: { penMode: next } });
      return next;
    },
  };
}

export type EditorCommands = ReturnType<typeof createEditorCommands>;
