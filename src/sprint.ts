/**
 * "One sprint, step by step": the animated figure on the DevOps team page.
 *
 * The page authors everything a reader needs: the board's columns, the sprint's
 * ten days, and an ordered list of steps in words. This module turns that list
 * into a player. Each step names a stop on the loop, a day of the sprint, and
 * the board state of each goal, all as data attributes on the step itself, so
 * the text and the motion cannot drift apart:
 *
 *   <li data-stop="review" data-day="4" data-goals="a:review b:in_progress c:backlog">
 *
 * tests/sprint.test.mjs reads the same attributes and checks every move against
 * the board's own rules (one state forward at a time, or a send-back to
 * in_progress), so the figure cannot show a move the tool would refuse.
 *
 * The page starts with a made-up sample sprint. The "What if" demo (src/whatif.ts)
 * hands the same player another sprint when a visitor loads a project, and can
 * leave the last steps open while a model writes, so there is one board and one
 * set of rules for how it moves.
 *
 * Without scripting the figure is a finished picture: the loop, the board as
 * the last step leaves it, and all the steps as a numbered list. With reduced
 * motion the player still works, but nothing plays by itself and every change
 * is immediate.
 */
import { prefersReducedMotion } from "./display.js";

/** The board's states, in order (the DevOps tool's references/board.md). */
export const BOARD_STATES = ["backlog", "ready", "in_progress", "review", "qa", "security", "done"] as const;
export type BoardState = (typeof BOARD_STATES)[number];

/**
 * The loop's stops, in the order work meets them, and where each sits on the
 * figure-of-eight as a fraction of its length. The left lobe is the sprint's
 * building half, the right lobe its checking and releasing half.
 */
export const LOOP_STOPS = {
  plan: 0.1,
  research: 0.2,
  code: 0.3,
  review: 0.4,
  qa: 0.6,
  security: 0.7,
  approve: 0.8,
  learn: 0.9,
} as const;
export type LoopStop = keyof typeof LOOP_STOPS;

export interface SprintStep {
  readonly stop: LoopStop;
  readonly day: number;
  /** Goal id to board state. */
  readonly goals: ReadonlyMap<string, BoardState>;
}

function isStop(value: string): value is LoopStop {
  return Object.prototype.hasOwnProperty.call(LOOP_STOPS, value);
}

function isState(value: string): value is BoardState {
  return (BOARD_STATES as readonly string[]).includes(value);
}

/** "a:review b:done" as a map; undefined when any part is not a goal and a known state. */
export function parseGoals(value: string): Map<string, BoardState> | undefined {
  const goals = new Map<string, BoardState>();
  for (const part of value.trim().split(/\s+/)) {
    const [goal, state, extra] = part.split(":");
    if (!goal || state === undefined || extra !== undefined || !isState(state)) return undefined;
    goals.set(goal, state);
  }
  return goals;
}

/** A step from its attributes; undefined when one is missing or unknown. */
export function parseStep(stop: string, day: string, goals: string): SprintStep | undefined {
  const parsed = parseGoals(goals);
  const dayNumber = Number(day);
  if (!isStop(stop) || parsed === undefined || !Number.isInteger(dayNumber) || dayNumber < 1) return undefined;
  return { stop, day: dayNumber, goals: parsed };
}

/** Whether the board allows this move: stay, one state forward, or a send-back from a judging state. */
export function isLegalMove(from: BoardState, to: BoardState): boolean {
  const start = BOARD_STATES.indexOf(from);
  const end = BOARD_STATES.indexOf(to);
  if (end === start || end === start + 1) return true;
  return to === "in_progress" && (from === "review" || from === "qa" || from === "security");
}

/**
 * How far the token travels along the loop between two stops, as a signed
 * fraction of its length. Work moves forward round the loop; a send-back runs
 * backward along the way it came.
 */
export function travel(from: LoopStop, to: LoopStop, sentBack: boolean): number {
  const delta = LOOP_STOPS[to] - LOOP_STOPS[from];
  if (delta === 0) return 0;
  if (sentBack) return delta > 0 ? delta - 1 : delta;
  return delta > 0 ? delta : delta + 1;
}

/**
 * The signed distance the token moves when the figure goes from one step to
 * another. Going back a step undoes the move that led to it, across the loop's
 * seam as well; any other jump runs forward.
 */
export function travelBetween(
  steps: readonly { readonly stop: LoopStop; readonly sentBack: boolean }[],
  from: number,
  to: number,
): number {
  const start = steps[from];
  const end = steps[to];
  if (!start || !end) return 0;
  if (to === from - 1) return 0 - travel(end.stop, start.stop, start.sentBack);
  return travel(start.stop, end.stop, to === from + 1 && end.sentBack);
}

/** How long a step stays up while playing: long enough to read its words. */
export function readingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3800, 1600 + words * 260);
}

const TRAVEL_MS = 900;
const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** A step with its words, for a sprint that is not written in the page. */
export interface ToldStep extends SprintStep {
  readonly title: string;
  readonly note: string;
  readonly sentBack: boolean;
}

export interface SprintPlayer {
  /**
   * Put another sprint on the board, from its first step. With `more` the last
   * step holds, playing, until `extend` brings the rest.
   */
  load: (cards: readonly { readonly id: string; readonly title: string }[], steps: readonly ToldStep[], more?: boolean) => void;
  extend: (steps: readonly ToldStep[], more?: boolean) => void;
  /** Back to the sprint the page was written with. */
  reset: () => void;
}

function el(tag: string, text: string, className?: string): HTMLElement {
  const made = document.createElement(tag);
  made.textContent = text;
  if (className !== undefined) made.className = className;
  return made;
}

/** Start the player in one figure; undefined when the page lacks a part it needs. */
export function mountSprint(figure: HTMLElement): SprintPlayer | undefined {
  const list = figure.querySelector<HTMLElement>("[data-sprint-steps]");
  const written = Array.from(figure.querySelectorAll<HTMLElement>("[data-sprint-steps] > li"));
  const writtenSteps: SprintStep[] = [];
  for (const item of written) {
    const step = parseStep(item.dataset.stop ?? "", item.dataset.day ?? "", item.dataset.goals ?? "");
    if (step === undefined) return undefined;
    writtenSteps.push(step);
  }

  const path = figure.querySelector<SVGPathElement>("[data-loop-path]");
  const token = figure.querySelector<SVGGElement>("[data-loop-token]");
  const controls = figure.querySelector<HTMLElement>("[data-sprint-controls]");
  const back = figure.querySelector<HTMLButtonElement>("[data-sprint-back]");
  const next = figure.querySelector<HTMLButtonElement>("[data-sprint-next]");
  const play = figure.querySelector<HTMLButtonElement>("[data-sprint-play]");
  const playLabel = figure.querySelector<HTMLElement>("[data-sprint-play-label]");
  const count = figure.querySelector<HTMLElement>("[data-sprint-count]");
  const status = figure.querySelector<HTMLElement>("[data-sprint-status]");
  if (writtenSteps.length === 0 || !list || !path || !token || !controls || !back || !next || !play || !playLabel || !count || !status) return undefined;

  const stops = new Map(
    Array.from(figure.querySelectorAll<SVGGElement>("[data-loop-stop]")).map((el) => [el.dataset.loopStop ?? "", el]),
  );
  const columns = new Map(
    Array.from(figure.querySelectorAll<HTMLElement>("[data-board-state]")).map((el) => [el.dataset.boardState ?? "", el]),
  );
  // In goal order, so cards that share a column always stack the same way.
  const writtenCards = Array.from(figure.querySelectorAll<HTMLElement>("[data-goal]")).sort((a, b) =>
    (a.dataset.goal ?? "").localeCompare(b.dataset.goal ?? ""),
  );
  const days = Array.from(figure.querySelectorAll<HTMLElement>("[data-sprint-day]"));
  const length = path.getTotalLength();

  // The sprint on the board: the page's own, or one that was loaded.
  let items = written;
  let steps = writtenSteps;
  let cards = writtenCards;
  let index = 0;
  // More steps are on their way, so the last one here holds instead of ending.
  let more = false;
  let held = false;
  // Both count laps, so 1.1 is "plan" on the second time round. The marker is
  // drawn at `drawn` and heads for `target`; a step taken mid-move carries on
  // from where the marker is.
  let target: number = LOOP_STOPS[steps[0]?.stop ?? "plan"];
  let drawn = target;
  let frame = 0;
  let timer = 0;
  let playing = false;
  // The reader has used a control, so the figure no longer starts by itself.
  let taken = false;
  let visible = false;

  const placeToken = (at: number): void => {
    drawn = at;
    const point = path.getPointAtLength((((at % 1) + 1) % 1) * length);
    token.setAttribute("transform", `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`);
  };

  const moveToken = (delta: number): void => {
    window.cancelAnimationFrame(frame);
    target += delta;
    const from = drawn;
    const end = target;
    if (end === from || prefersReducedMotion()) {
      placeToken(end);
      return;
    }
    const started = performance.now();
    const draw = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - started) / TRAVEL_MS));
      placeToken(from + (end - from) * easeInOut(t));
      if (t < 1) frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
  };

  /** Put each card in its column, sliding from where it was (a FLIP move). */
  const moveCards = (step: SprintStep, animate: boolean): void => {
    const before = new Map(cards.map((card) => [card, card.getBoundingClientRect()]));
    for (const card of cards) {
      const column = columns.get(step.goals.get(card.dataset.goal ?? "") ?? "");
      const list = column?.querySelector("[data-board-cards]");
      if (list) list.append(card);
    }
    if (!animate) return;
    for (const card of cards) {
      const was = before.get(card);
      const is = card.getBoundingClientRect();
      if (!was || (was.left === is.left && was.top === is.top)) continue;
      card.animate(
        [{ transform: `translate(${was.left - is.left}px, ${was.top - is.top}px)` }, { transform: "none" }],
        { duration: 520, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
      );
    }
  };

  const setPlaying = (on: boolean): void => {
    playing = on;
    held = false;
    window.clearTimeout(timer);
    play.dataset.state = on ? "playing" : "paused";
    playLabel.textContent = on ? "Pause" : index === steps.length - 1 && !more ? "Replay" : "Play";
    if (on) schedule();
  };

  const placeOf = (at: number): string => `Step ${at + 1}${more ? "" : ` of ${steps.length}`}`;

  const show = (to: number, announce: boolean): void => {
    const step = steps[to];
    const item = items[to];
    if (!step || !item) return;

    const route = steps.map((each, at) => ({ stop: each.stop, sentBack: items[at]?.hasAttribute("data-sent-back") ?? false }));
    moveToken(travelBetween(route, index, to));
    index = to;

    figure.toggleAttribute("data-is-sent-back", item.hasAttribute("data-sent-back"));
    for (const [name, el] of stops) el.toggleAttribute("data-current", name === step.stop);
    items.forEach((el, at) => el.toggleAttribute("data-current", at === to));
    days.forEach((el, at) => {
      el.toggleAttribute("data-current", at + 1 === step.day);
      if (at + 1 === step.day) el.setAttribute("aria-current", "step");
      else el.removeAttribute("aria-current");
      el.toggleAttribute("data-past", at + 1 < step.day);
    });
    moveCards(step, !prefersReducedMotion());

    count.textContent = `${placeOf(to)} · day ${step.day}`;
    // A disabled button drops focus to the page, so hand it to its neighbour,
    // also when the figure reaches its last step by itself.
    const focused = document.activeElement;
    back.disabled = to === 0;
    next.disabled = to === steps.length - 1;
    if (focused === back && back.disabled) next.focus();
    if (focused === next && next.disabled) back.focus();
    // Spoken only when the reader moved it; a playing figure must not talk over them.
    if (announce) {
      const words = Array.from(item.children, (part) => (part.textContent ?? "").replace(/\s+/g, " ").trim().replace(/\.$/, ""));
      status.textContent = `${placeOf(to)}. ${words.join(". ")}.`;
    }
  };

  function schedule(): void {
    timer = window.setTimeout(() => {
      if (!playing) return;
      if (index >= steps.length - 1) {
        if (more) held = true;
        else setPlaying(false);
        return;
      }
      show(index + 1, false);
      if (index === steps.length - 1 && !more) setPlaying(false);
      else schedule();
    }, readingTime(items[index]?.textContent ?? ""));
  }

  const step = (by: number): void => {
    taken = true;
    setPlaying(false);
    show(Math.min(steps.length - 1, Math.max(0, index + by)), true);
    setPlaying(false);
  };
  back.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  play.addEventListener("click", () => {
    taken = true;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index === steps.length - 1 && !more) show(0, false);
    setPlaying(true);
  });

  const itemFor = (told: ToldStep): HTMLElement => {
    const item = el("li", "");
    item.dataset.stop = told.stop;
    item.dataset.day = String(told.day);
    item.toggleAttribute("data-sent-back", told.sentBack);
    item.append(el("strong", told.title), " ", el("span", told.note));
    return item;
  };

  /** Put a sprint on the board as its first step has it, before anything is seen to move. */
  const open = (nextItems: HTMLElement[], nextSteps: SprintStep[], nextCards: HTMLElement[], waits: boolean): void => {
    setPlaying(false);
    resume = false;
    for (const card of cards) card.remove();
    items = nextItems;
    steps = nextSteps;
    cards = nextCards;
    more = waits;
    list.replaceChildren(...items);
    status.textContent = "";
    index = 0;
    window.cancelAnimationFrame(frame);
    target = LOOP_STOPS[steps[0]?.stop ?? "plan"];
    placeToken(target);
    const opening = steps[0];
    if (opening) moveCards(opening, false);
    show(0, false);
    setPlaying(false);
  };

  /** Start by itself, now or when it is next seen, as the page's own sprint does. */
  const begin = (): void => {
    taken = false;
    if (!visible || prefersReducedMotion()) return;
    taken = true;
    setPlaying(true);
  };

  // Plays once when it is first read, and holds still whenever it is off screen.
  let resume = false;
  new IntersectionObserver(
    (entries) => {
      visible = entries.at(-1)?.isIntersecting ?? false;
      if (!visible) {
        resume = playing;
        if (playing) setPlaying(false);
        return;
      }
      if (prefersReducedMotion()) return;
      if (resume || !taken) {
        resume = false;
        taken = true;
        setPlaying(true);
      }
    },
    { threshold: 0.35 },
  ).observe(figure);

  figure.dataset.ready = "true";
  controls.hidden = false;
  count.hidden = false;
  open(written, writtenSteps, writtenCards, false);

  // Choosing reduced motion stops everything at once, on the page or in the
  // operating system: the timer, a marker on its way, and cards mid-slide.
  const onMotionChange = (): void => {
    if (!prefersReducedMotion()) return;
    if (playing) setPlaying(false);
    window.cancelAnimationFrame(frame);
    placeToken(target);
    for (const card of cards) for (const animation of card.getAnimations()) animation.cancel();
  };
  document.addEventListener("display-change", onMotionChange);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", onMotionChange);

  return {
    load: (goals, told, waits = false) => {
      open(told.map(itemFor), [...told], goals.map(({ id, title }) => {
        const card = el("li", title, "board-card");
        card.dataset.goal = id;
        return card;
      }), waits);
      begin();
    },
    extend: (told, waits = false) => {
      const waited = held;
      const added = told.map(itemFor);
      list.append(...added);
      items = [...items, ...added];
      steps = [...steps, ...told];
      more = waits;
      count.textContent = `${placeOf(index)} · day ${steps[index]?.day ?? 1}`;
      next.disabled = index === steps.length - 1;
      if (!waited || !playing) return;
      show(Math.min(index + 1, steps.length - 1), false);
      setPlaying(more || index < steps.length - 1);
    },
    reset: () => {
      open(written, writtenSteps, writtenCards, false);
      begin();
    },
  };
}
