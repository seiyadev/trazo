import { createBrowserRouter } from "react-router";

import { NotFound } from "@/app/NotFound";
import { RootLayout } from "@/app/RootLayout";
import { RouteError } from "@/app/RouteError";
import { DashboardPage } from "@/features/dashboard/DashboardPage";

export const router = createBrowserRouter([
  {
    Component: RootLayout,
    ErrorBoundary: RouteError,
    children: [
      { index: true, Component: DashboardPage },
      {
        // Lazy: Excalidraw (~320 KB gz) solo se carga al abrir un tablero.
        path: "b/:boardId",
        lazy: {
          Component: async () => (await import("@/features/editor/EditorPage")).EditorPage,
        },
      },
      {
        // Visor de enlaces de solo lectura: también lazy (usa Excalidraw).
        path: "s/:shareId",
        lazy: {
          Component: async () => (await import("@/features/share/ShareViewerPage")).ShareViewerPage,
        },
      },
      {
        // Sala en vivo para invitados: lazy como el editor.
        path: "r/:roomId",
        lazy: {
          Component: async () => (await import("@/features/room/RoomPage")).RoomPage,
        },
      },
      { path: "*", Component: NotFound },
    ],
  },
]);
