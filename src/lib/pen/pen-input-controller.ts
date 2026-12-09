// Controlador de entrada en modo lápiz, sin DOM: decide qué eventos llegan a
// Excalidraw y convierte los dedos en navegación (pan y zoom). Lo conecta
// src/features/editor/use-pen-input.ts con listeners de captura en `window`.
//
// Reglas:
// - El mouse y el lápiz pasan siempre.
// - Un dedo con el lápiz apoyado se descarta, esté donde esté: los listeners de
//   ventana de Excalidraw no filtran por pointerId y una palma cortaría el trazo.
// - Un dedo sobre el canvas pasa a ser nuestro y navega.
// - Los dedos que empezaron fuera del canvas (sobre la UI) no se tocan.

import { beginGesture, type FingerGesture, gestureTarget, IDLE_GESTURE } from "@/lib/pen/finger-gesture";
import {
  contextMenuVerdict,
  type PointerCounts,
  type PointerKind,
  type TouchPoint,
  touchEndVerdict,
  touchStartVerdict,
  type Verdict,
} from "@/lib/pen/input-policy";
import type { CanvasOffset, CanvasViewport, Point, ViewportValue } from "@/lib/pen/viewport-math";

export interface PenPointer {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly x: number;
  readonly y: number;
  readonly onCanvas: boolean;
}

export interface PenInputDeps {
  /** Modo lápiz activo y editable; se consulta en cada evento. */
  isActive(): boolean;
  oneFingerPan(): boolean;
  readViewport(): CanvasViewport;
  /** `settled` = fin del gesto (Excalidraw regenera las cachés a la escala final). */
  applyViewport(next: ViewportValue, settled: boolean): void;
  /** Programa un callback en el próximo frame; devuelve cómo cancelarlo. */
  requestFrame(callback: () => void): () => void;
  /** Un dedo empezó a navegar: el binding cierra los menús abiertos de Excalidraw. */
  onFingerDown(): void;
}

export type GesturePhase = "start" | "change" | "end";

type FingerRole = "navigate" | "ignore";

interface Finger {
  readonly point: Point;
  readonly role: FingerRole;
}

export interface PenInputSnapshot {
  readonly fingers: number;
  readonly pens: number;
  readonly gesture: FingerGesture["kind"];
}

const NO_OFFSET: CanvasOffset = { offsetLeft: 0, offsetTop: 0 };

export class PenInputController {
  private readonly deps: PenInputDeps;
  private readonly pens = new Set<number>();
  private readonly fingers = new Map<number, Finger>();
  private gesture: FingerGesture = IDLE_GESTURE;
  private offset: CanvasOffset = NO_OFFSET;
  /** Último viewport calculado por el gesto; Excalidraw lo aplica de forma asíncrona. */
  private latest: ViewportValue | null = null;
  private hasPendingFrame = false;
  private cancelFrame: (() => void) | null = null;
  private lastEnded: PointerKind | null = null;
  private swallowingGesture = false;

  constructor(deps: PenInputDeps) {
    this.deps = deps;
  }

  pointerDown(pointer: PenPointer): Verdict {
    if (pointer.pointerType === "pen") return this.penDown(pointer);
    if (pointer.pointerType !== "touch") return "pass";
    return this.fingerDown(pointer);
  }

  pointerMove(pointer: PenPointer): Verdict {
    if (pointer.pointerType !== "touch") return "pass";

    const finger = this.fingers.get(pointer.pointerId);
    if (!finger) return "pass";

    this.fingers.set(pointer.pointerId, { ...finger, point: pointOf(pointer) });
    if (finger.role === "navigate") this.updateTarget();
    return "swallow";
  }

  /** También para `pointercancel`. */
  pointerUp(pointer: PenPointer): Verdict {
    if (pointer.pointerType === "pen") {
      this.pens.delete(pointer.pointerId);
      this.lastEnded = "pen";
      return "pass";
    }
    if (pointer.pointerType !== "touch") return "pass";

    const finger = this.fingers.get(pointer.pointerId);
    if (!finger) return "pass";

    this.fingers.delete(pointer.pointerId);
    this.lastEnded = "finger";
    if (finger.role === "navigate") this.afterNavigatingFingerLifted();
    return "swallow";
  }

  touchStart(touches: readonly TouchPoint[], onCanvas: boolean): Verdict {
    if (!onCanvas || !this.deps.isActive()) return "pass";
    return touchStartVerdict(touches, this.counts());
  }

  touchEnd(changed: readonly TouchPoint[], remaining: readonly TouchPoint[], onCanvas: boolean): Verdict {
    if (!onCanvas || !this.deps.isActive()) return "pass";
    return touchEndVerdict(changed, remaining, this.counts(), this.lastEnded);
  }

  /**
   * Gestos de Safari (`gesturestart/change/end`). Excalidraw solo los ignora si
   * tiene 2 punteros propios; como no le llegan los dedos, haría zoom doble.
   */
  safariGesture(phase: GesturePhase): Verdict {
    if (phase === "start") this.swallowingGesture = this.fingers.size > 0;
    const verdict: Verdict = this.swallowingGesture ? "swallow" : "pass";
    if (phase === "end") this.swallowingGesture = false;
    return verdict;
  }

  contextMenu(pointerType: string | undefined, onCanvas: boolean): Verdict {
    if (!onCanvas || !this.deps.isActive()) return "pass";
    return contextMenuVerdict(pointerType, this.counts());
  }

  /** Pérdida de foco o pestaña oculta: los `pointerup` pendientes pueden no llegar nunca. */
  reset(): void {
    this.settle();
    this.fingers.clear();
    this.pens.clear();
    this.lastEnded = null;
    this.swallowingGesture = false;
  }

  snapshot(): PenInputSnapshot {
    return { fingers: this.fingers.size, pens: this.pens.size, gesture: this.gesture.kind };
  }

  private penDown(pointer: PenPointer): Verdict {
    if (!pointer.onCanvas) return "pass";

    // Se registra aunque el modo lápiz esté apagado: Excalidraw lo enciende con
    // este mismo pointerdown, y una palma posterior debe verse como palma.
    this.pens.add(pointer.pointerId);
    if (this.fingers.size > 0) this.ignoreFingers();
    return "pass";
  }

  private fingerDown(pointer: PenPointer): Verdict {
    if (!this.deps.isActive()) return "pass";

    if (this.pens.size > 0) {
      this.fingers.set(pointer.pointerId, { point: pointOf(pointer), role: "ignore" });
      return "swallow";
    }
    if (!pointer.onCanvas) return "pass";

    this.fingers.set(pointer.pointerId, { point: pointOf(pointer), role: "navigate" });
    this.deps.onFingerDown();
    this.restartGesture();
    return "swallow";
  }

  /** El lápiz manda: los dedos que había (palma apoyada antes) dejan de navegar. */
  private ignoreFingers(): void {
    this.settle();
    for (const [id, finger] of this.fingers) {
      this.fingers.set(id, { ...finger, role: "ignore" });
    }
  }

  private afterNavigatingFingerLifted(): void {
    if (this.navigatingFingers().size > 0) {
      this.restartGesture();
      return;
    }
    this.settle();
  }

  /**
   * Reinicia el gesto con los dedos actuales partiendo del último viewport
   * calculado (Excalidraw aún puede no haberlo aplicado), así no hay salto al
   * pasar de 2 dedos a 1 o de 1 a 2.
   */
  private restartGesture(): void {
    const current = this.deps.readViewport();
    const base: CanvasViewport = { ...current, ...this.latest };
    this.offset = { offsetLeft: current.offsetLeft, offsetTop: current.offsetTop };
    this.gesture = beginGesture(this.navigatingFingers(), base, { oneFingerPan: this.deps.oneFingerPan() });
  }

  private updateTarget(): void {
    const target = gestureTarget(this.gesture, this.navigatingFingers(), this.offset);
    if (!target) return;

    this.latest = target;
    this.hasPendingFrame = true;
    this.scheduleFrame();
  }

  /** Varios movimientos dentro de un frame se aplican una sola vez. */
  private scheduleFrame(): void {
    if (this.cancelFrame) return;

    this.cancelFrame = this.deps.requestFrame(() => {
      this.cancelFrame = null;
      if (!this.latest || !this.hasPendingFrame) return;
      this.hasPendingFrame = false;
      this.deps.applyViewport(this.latest, false);
    });
  }

  /** Termina el gesto aplicando el viewport final como asentado; un toque sin movimiento no aplica nada. */
  private settle(): void {
    this.cancelFrame?.();
    this.cancelFrame = null;
    if (this.latest) this.deps.applyViewport(this.latest, true);
    this.latest = null;
    this.hasPendingFrame = false;
    this.gesture = IDLE_GESTURE;
  }

  private navigatingFingers(): Map<number, Point> {
    const navigating = new Map<number, Point>();
    for (const [id, finger] of this.fingers) {
      if (finger.role === "navigate") navigating.set(id, finger.point);
    }
    return navigating;
  }

  private counts(): PointerCounts {
    return { fingers: this.fingers.size, pens: this.pens.size };
  }
}

function pointOf(pointer: PenPointer): Point {
  return { x: pointer.x, y: pointer.y };
}
