/**
 * Memoria de navegación entre el dashboard y el editor: volver de un tablero regresa a la misma
 * vista (carpeta, filtros, búsqueda) y deja el foco en la tarjeta del tablero (WCAG 2.4.3).
 * Vive en memoria: tras recargar, "Tableros" lleva a la vista principal.
 */
let lastDashboardUrl = "/";
let openedBoardId: string | null = null;

export function rememberDashboardUrl(url: string) {
  lastDashboardUrl = url;
}

export function dashboardUrl(): string {
  return lastDashboardUrl;
}

export function rememberOpenedBoard(boardId: string) {
  openedBoardId = boardId;
}

export function openedBoard(): string | null {
  return openedBoardId;
}

/** El dashboard lo usa una sola vez al montarse: después, el foco ya no debe saltar a esa tarjeta. */
export function forgetOpenedBoard() {
  openedBoardId = null;
}
