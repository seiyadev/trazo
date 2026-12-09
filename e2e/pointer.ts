import type { Page } from "@playwright/test";

// Lápiz y dedos sintéticos: Playwright no tiene lápiz y su pantalla táctil solo
// hace taps, así que se despachan PointerEvent directamente sobre el canvas.
// Excalidraw llama setPointerCapture con el pointerId, y los navegadores lanzan
// error si ese puntero no existe: el lápiz usa el id 1 (el del mouse, siempre
// activo). Los dedos usan otros ids porque en modo lápiz Excalidraw no los ve.

export const PEN_ID = 1;
export const FINGER_A = 11;
export const FINGER_B = 12;

const INTERACTIVE_CANVAS = "canvas.excalidraw__canvas.interactive";

/** Presión distinta de 0.5: con 0.5 Excalidraw asume un dispositivo sin presión. */
const PEN_PRESSURE = 0.7;

export interface Spot {
  x: number;
  y: number;
}

type PointerKind = "pen" | "touch";
type PointerEventType = "pointerdown" | "pointermove" | "pointerup" | "pointercancel" | "pointerout";

interface PointerInit extends Spot {
  type: PointerEventType;
  pointerType: PointerKind;
  pointerId: number;
  /** 1 = en contacto, 0 = hover. */
  buttons: number;
  pressure: number;
}

async function dispatch(page: Page, init: PointerInit) {
  await page.evaluate(
    ({ selector, init: { type, x, y, ...rest } }) => {
      const canvas = document.querySelector(selector);
      if (!canvas) throw new Error("No interactive canvas");
      canvas.dispatchEvent(
        new PointerEvent(type, {
          ...rest,
          bubbles: true,
          cancelable: true,
          composed: true,
          isPrimary: true,
          clientX: x,
          clientY: y,
          button: type === "pointermove" || type === "pointerout" ? -1 : 0,
          width: 1,
          height: 1,
        }),
      );
    },
    { selector: INTERACTIVE_CANVAS, init },
  );
}

/** Espera dos frames: Excalidraw procesa un pointermove por frame (throttleRAF). */
export async function nextFrame(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

export async function pointerDown(page: Page, kind: PointerKind, pointerId: number, at: Spot) {
  await dispatch(page, { type: "pointerdown", pointerType: kind, pointerId, ...at, buttons: 1, pressure: pressureOf(kind) });
}

export async function pointerMove(page: Page, kind: PointerKind, pointerId: number, at: Spot) {
  await dispatch(page, { type: "pointermove", pointerType: kind, pointerId, ...at, buttons: 1, pressure: pressureOf(kind) });
  await nextFrame(page);
}

export async function pointerUp(page: Page, kind: PointerKind, pointerId: number, at: Spot) {
  await dispatch(page, { type: "pointerup", pointerType: kind, pointerId, ...at, buttons: 0, pressure: 0 });
  await nextFrame(page);
}

/** El lápiz cerca de la pantalla sin tocarla (Apple Pencil hover, S Pen Air view). */
export async function penHover(page: Page, at: Spot) {
  await dispatch(page, { type: "pointermove", pointerType: "pen", pointerId: PEN_ID, ...at, buttons: 0, pressure: 0 });
  await nextFrame(page);
}

export async function penLeave(page: Page, at: Spot) {
  await dispatch(page, { type: "pointerout", pointerType: "pen", pointerId: PEN_ID, ...at, buttons: 0, pressure: 0 });
  await nextFrame(page);
}

/** Recorre los puntos con un solo puntero: down en el primero, move por cada uno, up en el último. */
export async function drag(page: Page, kind: PointerKind, pointerId: number, path: Spot[]) {
  const [first, ...rest] = path;
  await pointerDown(page, kind, pointerId, first);
  for (const spot of rest) await pointerMove(page, kind, pointerId, spot);
  await pointerUp(page, kind, pointerId, path.at(-1)!);
}

export async function penTap(page: Page, at: Spot) {
  await drag(page, "pen", PEN_ID, [at]);
}

/** Centro del canvas en coordenadas de la ventana. */
export async function canvasCenter(page: Page): Promise<Spot> {
  const box = await page.locator(INTERACTIVE_CANVAS).boundingBox();
  if (!box) throw new Error("Canvas not visible");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function pressureOf(kind: PointerKind): number {
  return kind === "pen" ? PEN_PRESSURE : 0.5;
}
