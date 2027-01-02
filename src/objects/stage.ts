/**
 * What every moving object on the site shares: one clock, springs, and a way to
 * take hold of a part.
 *
 * An object is a function that is given a Stage and returns step() and draw().
 * step() is the physics, always called with the same small amount of time;
 * draw() puts the result on the screen once a frame. An object works in its own
 * units (its width and height), whatever size it is shown at.
 *
 * Three states decide what moves:
 *   - on screen, motion wanted: it runs by itself and answers to the hand;
 *   - paused by its button: it stands still until somebody touches it;
 *   - less motion asked for: nothing travels. What a visitor does goes straight
 *     to its result.
 */
import { icon } from "../icons.js";
import { prefersReducedMotion } from "../display.js";

export const TAU = Math.PI * 2;
/** One step of the physics, in seconds. */
const STEP = 1 / 120;
/** How long an object goes on moving after a touch while it is paused. */
const SETTLE = 1.6;
/** Long enough for everything a visitor starts to come to rest. */
const TO_REST = 3;
/** How far an object leans towards the pointer, in degrees. */
const LEAN = 5;

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
/** Goes towards `to` at the same pace whatever the frame rate. */
export const ease = (value: number, to: number, rate: number, dt: number): number =>
  to + (value - to) * Math.exp(-rate * dt);
export const between = (low: number, high: number): number => low + Math.random() * (high - low);
/** The shortest way round from one angle to another, signed. */
export const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Spring {
  x: number;
  to: number;
  v = 0;
  constructor(at: number, private readonly stiffness = 120, private readonly damping = 14) {
    this.x = at;
    this.to = at;
  }
  step(dt: number): number {
    this.v += ((this.to - this.x) * this.stiffness - this.v * this.damping) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

export interface Point {
  x: number;
  y: number;
}

export interface MovingObject {
  /** How long it has already been running when it is first seen, in seconds. */
  readonly lead?: number;
  step(dt: number): void;
  draw(): void;
  resized?(): void;
}

export interface Hold {
  /** What the pointer takes hold of. */
  grip: Element;
  /** The same thing for the keyboard. */
  button: HTMLButtonElement;
  down?(at: Point): void;
  /** `finger` is true when it is not a mouse: the page may be about to scroll. */
  move?(at: Point, finger: boolean): void;
  /** `lost` is true when the browser took the pointer away, to scroll the page. */
  up?(lost: boolean): void;
  press(): void;
  nudge(x: number, y: number): void;
}

export interface Stage {
  readonly el: HTMLElement;
  /** Seconds this object has been running. */
  t: number;
  /** Whether it moves by itself just now. */
  auto: boolean;
  /** Whether what a visitor does should be shown as a movement at all. */
  readonly calm: boolean;
  find<T extends Element>(selector: string): T;
  findAll<T extends Element>(selector: string): T[];
  /** Say in the line below the object where things stand. */
  say(text: string): void;
  /** A visitor did something: keep moving until it has played out. */
  touched(): void;
  /** Where a pointer is, in the object's own units. */
  at(event: PointerEvent): Point;
  canvas(el: HTMLCanvasElement, box: readonly [number, number, number, number]): CanvasRenderingContext2D;
  hold(how: Hold): void;
}

export interface ObjectKind {
  readonly width: number;
  readonly height: number;
  /** What the object is, for somebody who cannot see it. */
  readonly label: string;
  readonly markup: string;
  /** Goes between the object and its line of text. */
  readonly controls?: string;
  run(stage: Stage): MovingObject;
}

interface Running {
  readonly stage: Stage;
  readonly object: MovingObject;
  seen: boolean;
  started: boolean;
  paused: boolean;
  held: number;
  /** Time not yet stepped through. */
  owed: number;
  settle: number;
}

const running: Running[] = [];
let frame = 0;
let last = 0;

function wake(): void {
  if (frame === 0) frame = requestAnimationFrame(tick);
}

function advance(one: Running, seconds: number): void {
  one.owed += seconds;
  while (one.owed >= STEP) {
    one.owed -= STEP;
    one.stage.t += STEP;
    one.object.step(STEP);
  }
}

function tick(now: number): void {
  frame = 0;
  const dt = last === 0 ? STEP : Math.min(0.05, (now - last) / 1000);
  last = now;
  let busy = false;
  for (const one of running) {
    if (!one.seen) continue;
    one.stage.auto = !one.paused && !prefersReducedMotion();
    if (!one.stage.auto && one.held === 0 && one.settle <= 0) continue;
    busy = true;
    if (one.held === 0) one.settle -= dt;
    advance(one, dt);
    one.object.draw();
  }
  if (busy) wake();
  else last = 0;
}

/** With less motion asked for, an object is at once where it would come to rest. */
function rest(one: Running): void {
  one.stage.auto = false;
  one.settle = 0;
  advance(one, TO_REST);
  one.object.draw();
}

export function mountStage(host: HTMLElement, kind: ObjectKind): void {
  const el = host.querySelector<HTMLElement>("[data-object-stage]");
  const note = host.querySelector<HTMLElement>("[data-object-note]");
  if (!el || !note) return;

  el.setAttribute("role", "group");
  el.setAttribute("aria-label", kind.label);
  el.innerHTML = `<div class="object-body" style="--w: ${kind.width}; --h: ${kind.height}">${kind.markup}</div>`;
  const body = el.firstElementChild as HTMLElement;
  if (kind.controls !== undefined) {
    const place = host.querySelector<HTMLElement>("[data-object-controls]");
    if (place) place.innerHTML = kind.controls;
  }

  const fits: Array<() => void> = [];
  const find = <T extends Element>(selector: string): T => {
    const found = host.querySelector<T>(selector);
    if (!found) throw new Error(`Moving object is missing ${selector}`);
    return found;
  };

  const touched = (): void => {
    if (prefersReducedMotion() && one.held === 0) {
      if (one.started) rest(one);
      return;
    }
    one.settle = SETTLE;
    wake();
  };

  const stage: Stage = {
    el: body,
    t: 0,
    auto: !prefersReducedMotion(),
    get calm() {
      return prefersReducedMotion();
    },
    find,
    findAll: <T extends Element>(selector: string) => Array.from(host.querySelectorAll<T>(selector)),
    say(text) {
      if (note.textContent !== text) note.textContent = text;
    },
    touched,
    at(event) {
      const box = body.getBoundingClientRect();
      return {
        x: ((event.clientX - box.left) / box.width) * kind.width,
        y: ((event.clientY - box.top) / box.height) * kind.height,
      };
    },
    canvas(canvas, [x, y, width, height]) {
      const pen = canvas.getContext("2d");
      if (!pen) throw new Error("No canvas to draw on");
      const fit = (): void => {
        const scale = (Math.min(window.devicePixelRatio || 1, 2) * body.clientWidth) / kind.width;
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        pen.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
      };
      fits.push(fit);
      fit();
      return pen;
    },
    hold({ grip, button, down, move, up, press, nudge }) {
      let id: number | null = null;
      grip.addEventListener("pointerdown", (raw) => {
        const event = raw as PointerEvent;
        if (event.button !== 0 || id !== null) return;
        id = event.pointerId;
        grip.setPointerCapture(id);
        one.held += 1;
        body.classList.add("is-held");
        touched();
        wake();
        down?.(stage.at(event));
      });
      grip.addEventListener("pointermove", (raw) => {
        const event = raw as PointerEvent;
        if (event.pointerId === id) move?.(stage.at(event), event.pointerType !== "mouse");
      });
      const end = (raw: Event): void => {
        if ((raw as PointerEvent).pointerId !== id) return;
        id = null;
        one.held -= 1;
        if (one.held === 0) body.classList.remove("is-held");
        up?.(raw.type === "pointercancel");
        touched();
      };
      grip.addEventListener("pointerup", end);
      grip.addEventListener("pointercancel", end);
      // A click with no pointer behind it: Enter, Space, or a screen reader.
      button.addEventListener("click", (event) => {
        if (event.detail !== 0) return;
        press();
        touched();
      });
      button.addEventListener("keydown", (event) => {
        const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const)[
          event.key as "ArrowLeft"
        ];
        if (!way) return;
        event.preventDefault();
        nudge(way[0], way[1]);
        touched();
      });
    },
  };

  const one: Running = {
    stage,
    object: kind.run(stage),
    seen: false,
    started: false,
    paused: false,
    held: 0,
    owed: 0,
    settle: 0,
  };
  running.push(one);

  // The Pause button. With less motion asked for there is nothing to pause.
  const pause = document.createElement("button");
  pause.type = "button";
  pause.className = "object-pause";
  const showPause = (): void => {
    pause.innerHTML = `${icon(one.paused ? "play" : "pause")}<span class="visually-hidden">${one.paused ? "Play" : "Pause"} the animation</span>`;
    pause.hidden = prefersReducedMotion();
  };
  pause.addEventListener("click", () => {
    one.paused = !one.paused;
    one.settle = 0;
    showPause();
    wake();
  });
  showPause();
  host.append(pause);

  // It leans towards a mouse, as a thing does when you look round its edge.
  el.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || one.held > 0 || prefersReducedMotion()) return;
    const box = el.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    body.style.transform = `perspective(60rem) rotateX(${(-y * LEAN).toFixed(2)}deg) rotateY(${(x * LEAN).toFixed(2)}deg)`;
  });
  el.addEventListener("pointerleave", () => {
    if (one.held === 0) body.style.transform = "";
  });

  new IntersectionObserver(
    (entries) => {
      one.seen = entries[entries.length - 1]?.isIntersecting ?? false;
      if (one.seen && !one.started) {
        one.started = true;
        one.stage.auto = !prefersReducedMotion();
        // It was running before you came: it never starts from nothing.
        advance(one, one.object.lead ?? 0);
        if (!one.stage.auto) advance(one, TO_REST);
        one.object.draw();
      }
      if (one.seen) wake();
    },
    { rootMargin: "80px" },
  ).observe(el);

  new ResizeObserver(() => {
    for (const fit of fits) fit();
    one.object.resized?.();
    if (one.started) one.object.draw();
  }).observe(body);

  const motionChanged = (): void => {
    showPause();
    body.style.transform = "";
    if (prefersReducedMotion()) {
      if (one.started) rest(one);
    } else wake();
  };
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", motionChanged);
  new MutationObserver(motionChanged).observe(document.documentElement, { attributeFilter: ["data-motion"] });
}
