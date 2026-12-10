import { describe, expect, it, vi } from "vitest";

import { createEditorCommands } from "@/lib/excalidraw/commands";
import type { AppState, ExcalidrawImperativeAPI } from "@/lib/excalidraw/types";

function fakeApi(appState: Partial<AppState>) {
  const state = { ...appState } as AppState;
  const api = {
    getAppState: () => state,
    updateScene: vi.fn(({ appState: patch }: { appState: Partial<AppState> }) => Object.assign(state, patch)),
    setActiveTool: vi.fn(),
  };
  return { api, typed: api as unknown as ExcalidrawImperativeAPI };
}

describe("editor commands", () => {
  it("togglePenMode flips pen mode and marks the pen as detected", () => {
    const { api, typed } = fakeApi({ penMode: false, penDetected: false });
    const commands = createEditorCommands(typed);

    expect(commands.togglePenMode()).toBe(true);
    expect(api.updateScene).toHaveBeenLastCalledWith({ appState: { penMode: true, penDetected: true } });

    expect(commands.togglePenMode()).toBe(false);
    expect(api.updateScene).toHaveBeenLastCalledWith({ appState: { penMode: false, penDetected: true } });
  });
});
