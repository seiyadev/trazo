import type { ExcalidrawImperativeAPI, ToolType } from "@/lib/excalidraw/types";

type SwitchableTool = Exclude<ToolType, "image">;

/**
 * Comandos del editor a nivel de app. Hoy los usan los ítems de menú; un futuro
 * shell nativo para iPad puede conectar aquí el doble toque/apretón del Apple
 * Pencil (UIPencilInteraction), ya que Safari no expone esos gestos a la web.
 */
export function createEditorCommands(api: ExcalidrawImperativeAPI) {
  let toolBeforeEraser: SwitchableTool = "freedraw";

  return {
    setTool(type: SwitchableTool) {
      api.setActiveTool({ type });
    },
    /** Estilo Pencil: "cambiar a borrador y volver". */
    toggleEraser() {
      const current = api.getAppState().activeTool.type;
      if (current === "eraser") {
        api.setActiveTool({ type: toolBeforeEraser });
        return;
      }
      if (current !== "custom" && current !== "image") toolBeforeEraser = current;
      api.setActiveTool({ type: "eraser" });
    },
    /**
     * En modo lápiz los dedos hacen pan/zoom y solo el lápiz dibuja. Marca
     * penDetected como App.togglePenMode de Excalidraw (index.js:25743): así se
     * muestra su botón de modo lápiz y el siguiente toque no lo reactiva solo.
     */
    togglePenMode(): boolean {
      const next = !api.getAppState().penMode;
      api.updateScene({ appState: { penMode: next, penDetected: true } });
      return next;
    },
  };
}

export type EditorCommands = ReturnType<typeof createEditorCommands>;
