/**
 * The rules behind the opened-up computer (src/objects/machine.ts): in which
 * order work is done, which way a signal goes, and what a missing driver stops.
 *
 * They are Flinstone's own. Its queue has four layers, and layer 0 goes first.
 * Within a layer the oldest goes first, and work that is moved to another layer
 * joins the end of it (kernel/core/sched/priority_queue.c). The names of the
 * layers are in contracts/runtime/contract_p1_workqueue.h.
 */
import type { Point } from "./stage.js";

export const LANES = ["Urgent", "Normal", "Background", "Idle"] as const;

/** `lane` is where the work starts out. */
export interface Job {
  readonly name: string;
  readonly lane: number;
}
/**
 * The watchdog and the clean-up of memory and of network addresses are in
 * bg_jobs.c and net_background.c. The virtual machine (VM/devices/vm.c) puts
 * drawing the screen in layer 1 and saving a checkpoint in layer 3.
 */
export const JOBS: readonly Job[] = [
  { name: "Watchdog", lane: 0 },
  { name: "Screen", lane: 1 },
  { name: "Memory", lane: 2 },
  { name: "Network", lane: 2 },
  { name: "Checkpoint", lane: 3 },
];

export type Queue = number[][];
export const emptyQueue = (): Queue => LANES.map(() => []);
export const laneOf = (queue: Queue, job: number): number => queue.findIndex((lane) => lane.includes(job));

/** New work goes to the end of its lane. */
export function add(queue: Queue, job: number, lane: number): void {
  if (laneOf(queue, job) < 0) queue[lane]?.push(job);
}

/** The next piece of work: the oldest in the most urgent lane that has any. `held` is in somebody's hand. */
export function take(queue: Queue, held = -1): number | null {
  for (const lane of queue) {
    const at = lane.findIndex((job) => job !== held);
    if (at >= 0) return lane.splice(at, 1)[0] ?? null;
  }
  return null;
}

/** To the end of another lane. In its own lane it keeps its place. */
export function move(queue: Queue, job: number, lane: number): boolean {
  const from = laneOf(queue, job);
  if (from < 0 || from === lane || !queue[lane]) return false;
  queue[from]?.splice(queue[from]?.indexOf(job) ?? 0, 1);
  queue[lane]?.push(job);
  return true;
}

/** How many go before it. */
export function ahead(queue: Queue, job: number): number {
  const lane = laneOf(queue, job);
  if (lane < 0) return 0;
  return queue.slice(0, lane).reduce((sum, one) => sum + one.length, 0) + (queue[lane]?.indexOf(job) ?? 0);
}

/** One lane more urgent, and from the first one round to the last. */
export const pressed = (lane: number): number => (lane + LANES.length - 1) % LANES.length;

export const PARTS = ["Keyboard", "Screen", "Disk", "Network", "Clock"] as const;
export const [KEYBOARD, SCREEN, DISK, NETWORK, CLOCK] = [0, 1, 2, 3, 4] as const;
/** In a sentence. */
const CALLED = ["keyboard", "screen", "disk", "network", "clock"] as const;

/** The middle of each part's column, and of each lane. */
export const COLUMNS = [80, 200, 320, 440, 560] as const;
export const LANE_AT = [92, 244, 396, 548] as const;
/** Heights: where a signal leaves a part, the driver between part and kernel, and the wire inside the kernel. */
export const PART_TOP = 522;
export const DRIVER = { top: 378, bottom: 466 } as const;
export const BUS = 342;
/** Where the wire meets the processor. */
const PROCESSOR = { left: 226, right: 414, bottom: 350 } as const;

export interface Route {
  readonly part: number;
  readonly points: readonly Point[];
  readonly long: number;
  /** The stretch that lies in the driver, from the start of the route. */
  readonly from: number;
  readonly to: number;
}

const lengthOf = (points: readonly Point[]): number =>
  points.reduce((sum, at, i) => {
    const before = points[i - 1];
    return before ? sum + Math.hypot(at.x - before.x, at.y - before.y) : 0;
  }, 0);

/** From a part, through its driver, to the processor. Or the other way. */
export function route(part: number, up: boolean): Route {
  const x = COLUMNS[part] ?? COLUMNS[DISK];
  const end: Point[] =
    x < PROCESSOR.left ? [{ x, y: BUS }, { x: PROCESSOR.left, y: BUS }]
    : x > PROCESSOR.right ? [{ x, y: BUS }, { x: PROCESSOR.right, y: BUS }]
    : [{ x, y: PROCESSOR.bottom }];
  const points = [{ x, y: PART_TOP }, ...end];
  const long = lengthOf(points);
  const [near, far] = [PART_TOP - DRIVER.bottom, PART_TOP - DRIVER.top];
  return up ? { part, points, long, from: near, to: far } : { part, points: points.reverse(), long, from: long - far, to: long - near };
}

/** With its driver out, a signal gets as far as the gap. One that was in the driver is lost with it. */
export const stopped = (way: Route, gone: number, out: boolean): boolean => out && gone >= way.from && gone <= way.to;

export function placeAlong(points: readonly Point[], gone: number): Point {
  let left = Math.max(0, gone);
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1], points[i]];
    if (!from || !to) break;
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    if (left <= long) return { x: from.x + ((to.x - from.x) * left) / long, y: from.y + ((to.y - from.y) * left) / long };
    left -= long;
  }
  return points[points.length - 1] ?? { x: 0, y: 0 };
}

/** What goes through the machine. A tick is the clock's, and a request is the kernel's to the disk. */
export type Signal = "letter" | "echo" | "request" | "block" | "packet" | "tick";

export const HINT = "Press a key, the disk, the network card or the clock. Pull out a driver, or move a card to another lane.";

/** Said when a signal has come to its end. A letter and a request are only half of the way. */
export function arrived(what: Exclude<Signal, "letter" | "request">, letter = ""): string {
  switch (what) {
    case "echo": return `Your ${letter} went through the keyboard’s driver and the kernel, and the screen’s driver showed it.`;
    case "block": return "The kernel asked the disk for a block, and 512 bytes came back.";
    case "packet": return "A packet came in. The network driver passed it to the kernel.";
    case "tick": return "The clock ticks faster for a moment. Each tick goes into the kernel.";
  }
}

/** Said when a signal has met the gap where a driver was. */
export function lost(what: Signal, letter = ""): string {
  switch (what) {
    case "letter": return `The keyboard’s driver is out, so your ${letter} never reached the kernel.`;
    case "echo": return `The kernel has your ${letter}, but the screen’s driver is out, so nothing shows.`;
    case "request": return "The kernel asked for a block, but the disk’s driver is out.";
    case "block": return "The disk’s driver is out, so the block never reached the kernel.";
    case "packet": return "A packet came in, but the network driver is out, so it stopped there.";
    case "tick": return "The clock’s driver is out, so no tick reaches the kernel.";
  }
}

export const plugged = (part: number, out: boolean): string =>
  out
    ? `The ${CALLED[part]} driver is out. The kernel cannot reach the ${part === NETWORK ? "network card" : CALLED[part]}, and everything else goes on.`
    : `The ${CALLED[part]} driver is back in, and the ${part === NETWORK ? "network card" : CALLED[part]} works again.`;

/** Said when a card has been put in a lane. */
export function placed(queue: Queue, job: number): string {
  const [name, lane, before] = [JOBS[job]?.name ?? "", laneOf(queue, job), ahead(queue, job)];
  const where = `${name} is in the ${(LANES[lane] ?? "").toLowerCase()} lane.`;
  return before === 0 ? `${where} It goes next.` : `${where} ${before} ${before === 1 ? "card goes" : "cards go"} first.`;
}

/** Letters fill the screen row by row, and the oldest row goes when there is no more room. */
export const SCREEN_ROWS = 3;
export const SCREEN_COLUMNS = 5;
export function shown(text: string): string[] {
  const rows: string[] = [];
  for (let i = 0; i <= text.length; i += SCREEN_COLUMNS) rows.push(text.slice(i, i + SCREEN_COLUMNS));
  return rows.slice(-SCREEN_ROWS);
}
/** As much of the text as the screen can show, cut only at the start of a row. */
export function kept(text: string): string {
  const rows = Math.floor(text.length / SCREEN_COLUMNS) + 1;
  return text.slice(Math.max(0, rows - SCREEN_ROWS) * SCREEN_COLUMNS);
}

/** Where the cards of a lane lie: the first one lowest, nearest the processor. More than three move together. */
export const LANE_TOP = 62;
export const CARD = { width: 138, height: 48, step: 54 } as const;
export const cardAt = (place: number, count: number): number => {
  const step = Math.min(CARD.step, (2 * CARD.step) / Math.max(1, count - 1));
  return LANE_TOP + 2 * CARD.step + CARD.height / 2 - place * step;
};
/** The lane under a point, or null when it is not over the lanes. */
export function laneAt(x: number, y: number): number | null {
  if (y > 250 || y < -40 || x < -20 || x > 660) return null;
  return LANE_AT.reduce((best: number, at, lane) => (Math.abs(at - x) < Math.abs((LANE_AT[best] ?? 0) - x) ? lane : best), 0);
}
