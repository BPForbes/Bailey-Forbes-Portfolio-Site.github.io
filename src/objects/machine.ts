/**
 * Flinstone's surroundings as one opened-up computer. Below lie the parts, each
 * with a driver plugged in above it. The kernel is the dark block in the middle,
 * with the processor on it. Above that, work waits in four lanes.
 *
 * Whatever happens takes the road it takes in the kernel: a key goes through its
 * driver to the kernel, and from there through the screen's driver to the screen.
 * A driver can be pulled out. Then its signals end at the gap.
 *
 * Left alone, somebody types, packets come in and the disk is read. As soon as a
 * visitor takes part, only the visitor does those things. The clock and the work
 * go on. It is an illustration. The real kernel is in the lab on the same page.
 */
import {
  add, arrived, cardAt, CARD, CLOCK, COLUMNS, DISK, DRIVER, emptyQueue, HINT, JOBS, KEYBOARD, kept, LANE_AT, laneAt, laneOf, LANES, lost,
  move, NETWORK, PART_TOP, PARTS, placeAlong, placed, plugged, pressed, route, SCREEN, SCREEN_ROWS, shown, stopped, take, type Route,
  type Signal,
} from "./machine-rules.js";
import { between, clamp, ease, Spring, TAU, type ObjectKind, type Point } from "./stage.js";

const HEIGHT = 676;
/** After a visitor, how long before the machine is used by itself again. */
const QUIET = 7;
/** With nothing moving, everything has to be over within the three seconds a stage gives it. */
const HURRY = 5;
/** How fast a signal goes, in units a second. */
const PACE = 250;
/** How long the network driver keeps a packet before the kernel has it. */
const KEPT = 0.35;
/** How far below its socket a driver hangs when it is out, and how far it has to be moved to come loose. */
const OUT = 34;
const LOOSE = 8;
const DRAGGED = 9;
/** Seconds between two ticks, and between two when the clock is hurried. */
const TICK = 1;
const FAST = 0.24;

const KEYS = ["H", "E", "L", "O"] as const;
const WORD = [0, 1, 2, 2, 3] as const;
const TOP = 510;
const SIDE = 112;
/** Where the card lies that is being worked on. */
const DESK: Point = { x: 320, y: 306 };

const layer = (inside: string, name = ""): string =>
  `<svg class="object-layer ${name}" viewBox="0 0 640 ${HEIGHT}" aria-hidden="true" focusable="false">${inside}</svg>`;
const screw = (x: number, y: number, size: number): string =>
  `<use href="#o-screw" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"/>`;
const box = (x: number, y: number, w: number, h: number, r: number, rest: string): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${rest}/>`;
const lit = (x: number, y: number, name: string): string =>
  `<circle cx="${x}" cy="${y}" r="7" fill="#050b1a" opacity=".7"/><circle class="usb-light" ${name} cx="${x}" cy="${y}" r="5"/>`;
/** A block with a side to it: shadow, side, top and a lit edge. */
const slab = (x: number, y: number, w: number, h: number, r: number, deep: number, side: string, top: string): string =>
  `${box(x + deep * 1.6, y + deep * 1.8, w, h, r, 'fill="#050b1a" opacity=".35"')}${box(x + deep, y + deep, w, h, r, `fill="${side}"`)}${box(x + deep / 2, y + deep / 2, w, h, r, `fill="${side}"`)}${box(x, y, w, h, r, `fill="${top}"`)}${box(x + 1, y + 1, w - 2, h - 2, r - 1, 'fill="none" stroke="url(#o-edge)" stroke-width="2"')}`;
const label = (x: number, y: number, text: string): string =>
  `<text x="${x}" y="${y + 1.2}" font-size="20" font-weight="600" text-anchor="middle" fill="#fff" opacity=".6">${text}</text><text x="${x}" y="${y}" font-size="20" font-weight="600" text-anchor="middle" fill="#10151c">${text}</text>`;

const lanes = LANE_AT.map((x, i) => `
  ${label(x, 42, LANES[i] ?? "")}
  <path d="M${x - 74} 236V64Q${x - 74} 54 ${x - 64} 54H${x + 64}Q${x + 74} 54 ${x + 74} 64V236Z" fill="url(#machine-well)"/>
  <path d="M${x - 73} 236V64Q${x - 73} 55 ${x - 64} 55H${x + 64}" fill="none" stroke="#030814" stroke-opacity=".8" stroke-width="3"/><path d="M${x + 74.5} 62V236" stroke="#fff" stroke-opacity=".75" stroke-width="1.6"/>
  <path d="M${x - 26} 224L${x} 233L${x + 26} 224" fill="none" stroke="#7f9fdd" stroke-opacity=".5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`).join("");

const wires = COLUMNS.map((_, part) => {
  const d = route(part, true).points.map((at, i) => `${i === 0 ? "M" : "L"}${at.x} ${i === 0 ? 372 : at.y}`).join("");
  return `<path d="${d}" stroke="#050b1a" stroke-width="9"/><path d="${d}" stroke="#4f77c8" stroke-width="5"/><path d="${d}" stroke="#bcd0f7" stroke-width="1.4" transform="translate(-1 -1)"/>`;
}).join("");

const KERNEL = `
  ${slab(18, 240, 598, 122, 12, 7, "#0a1222", "url(#o-dark)")}
  ${box(26, 248, 582, 106, 8, 'fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.5"')}
  <text x="42" y="294" font-size="34" font-weight="700" fill="#fff">Kernel</text>
  <g stroke-linecap="round">${Array.from({ length: 8 }, (_, i) => `<path d="M${446 + i * 20} 264V318" stroke="#0a1222" stroke-width="8"/><path d="M${450.5 + i * 20} 265V317" stroke="#8b98ad" stroke-opacity=".6" stroke-width="1.4"/>`).join("")}</g>
  <g fill="none" stroke-linejoin="round">${wires}</g>
  <g fill="url(#o-tube)">${Array.from({ length: 9 }, (_, i) => `${box(240 + i * 19, 243, 8, 114, 2, "")}`).join("")}</g>
  ${slab(230, 249, 180, 102, 8, 3, "#5f6d85", "url(#o-steel)")}
  ${box(240, 276, 160, 60, 5, 'fill="url(#machine-well)"')}
  <text x="320" y="270" font-size="19" font-weight="600" text-anchor="middle" fill="#10151c">Processor</text>
  ${box(240, 340, 160, 6, 3, 'fill="#26334d"')}`;

/** The dark tray a part stands in, about its own upper left corner. */
const tray = (part: number): string => slab((COLUMNS[part] ?? 0) - SIDE / 2, TOP, SIDE, SIDE, 11, 5, "#0a1222", "url(#o-dark)");
const [KX, SX, DX, NX, CX] = COLUMNS;
const SCREEN_PART = `${tray(SCREEN)}${box(SX - 49, TOP + 7, 98, 84, 5, 'fill="#030814"')}${box(SX - 47, TOP + 9, 94, 80, 4, 'fill="url(#machine-glass)"')}
  <path d="M${SX - 14} ${TOP + 101.5}H${SX + 14}" stroke="#050b1a" stroke-width="5" stroke-linecap="round"/>`;
const DISK_PART = `${tray(DISK)}${box(DX - 50, TOP + 6, 100, 100, 9, 'fill="url(#o-steel)"')}<circle cx="${DX - 2}" cy="${TOP + 54}" r="47" fill="#0d1628"/>`;
const NETWORK_PART = `${slab(NX - SIDE / 2, TOP, SIDE, SIDE, 9, 5, "#061331", "url(#o-navy)")}
  <g fill="none" stroke="#7f9fdd" stroke-opacity=".6" stroke-width="2"><path d="M${NX - 36} ${TOP + 30}V${TOP + 6}M${NX - 24} ${TOP + 30}V${TOP + 6}M${NX - 12} ${TOP + 30}V${TOP + 6}M${NX} ${TOP + 30}V${TOP + 6}M${NX + 34} ${TOP + 62}V${TOP + 40}H${NX + 14}"/></g>
  ${slab(NX - 44, TOP + 18, 56, 32, 3, 2.5, "#050b1a", "url(#o-dark)")}
  ${slab(NX - 30, TOP + 62, 60, 45, 4, 2.5, "#5f6d85", "url(#o-steel)")}<path d="M${NX - 22} ${TOP + 101}V${TOP + 78}H${NX - 11}V${TOP + 71}H${NX + 11}V${TOP + 78}H${NX + 22}V${TOP + 101}Z" fill="#050b1a"/>
  <path d="${[-14, -7, 0, 7, 14].map((x) => `M${NX + x} ${TOP + 100}V${TOP + 88}`).join("")}" stroke="url(#o-dome)" stroke-width="3"/>
  ${screw(NX + 42, TOP + 98, 14)}${screw(NX - 43, TOP + 98, 14)}`;
const CLOCK_PART = `<circle cx="${CX + 8}" cy="${TOP + 65}" r="55" fill="#050b1a" opacity=".35"/><circle cx="${CX + 4}" cy="${TOP + 60}" r="55" fill="#0a1222"/><circle cx="${CX}" cy="${TOP + 56}" r="55" fill="url(#o-steel)"/><circle cx="${CX}" cy="${TOP + 56}" r="54" fill="none" stroke="url(#o-edge)" stroke-width="2"/>
  <circle cx="${CX}" cy="${TOP + 56}" r="46" fill="#5f6d85"/><circle cx="${CX + 1}" cy="${TOP + 57}" r="44.5" fill="#fbfcfe"/>
  <g stroke="#182236" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => `<path d="M${CX + 38 * Math.sin((i * TAU) / 12)} ${TOP + 56 - 38 * Math.cos((i * TAU) / 12)}L${CX + (i % 3 ? 34 : 29) * Math.sin((i * TAU) / 12)} ${TOP + 56 - (i % 3 ? 34 : 29) * Math.cos((i * TAU) / 12)}" stroke-width="${i % 3 ? 2.4 : 4.5}"/>`).join("")}</g>`;

const CHASSIS = "M26 6H608Q628 6 628 26V642Q628 662 608 662H26Q6 662 6 642V26Q6 6 26 6Z";
const BASE = `
  <defs>
    <linearGradient id="machine-well" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1427"/><stop offset="1" stop-color="#223150"/></linearGradient>
    <linearGradient id="machine-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d3156"/><stop offset="1" stop-color="#081226"/></linearGradient>
    <linearGradient id="machine-blue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a8af0"/><stop offset=".45" stop-color="#1f5fd0"/><stop offset="1" stop-color="#0d3a8c"/></linearGradient>
    <linearGradient id="machine-cap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfcfe"/><stop offset="1" stop-color="#ccd5e2"/></linearGradient>
  </defs>
  <path d="${CHASSIS}" fill="#0e1729" opacity=".4" transform="translate(7 8)"/><path d="${CHASSIS}" fill="#5f6d85" transform="translate(4 5)"/>
  <g filter="url(#o-cast)"><path d="${CHASSIS}" fill="url(#o-steel)"/></g><path d="${CHASSIS}" fill="none" stroke="url(#o-edge)" stroke-width="2.5"/>
  ${lanes}${KERNEL}
  ${tray(KEYBOARD)}${SCREEN_PART}${DISK_PART}${NETWORK_PART}${CLOCK_PART}
  ${COLUMNS.map((x, i) => label(x, 649, PARTS[i] ?? "")).join("")}`;

const keyAt = (key: number): Point => ({ x: KX - 53.5 + (key % 2) * 55, y: TOP + 2.5 + Math.floor(key / 2) * 55 });
const CAPS = KEYS.map((key, i) => {
  const { x, y } = keyAt(i);
  return `${box(x + 1, y + 2, 50, 51, 8, 'fill="#030814"')}<g data-cap>${box(x + 1.5, y + 4, 49, 47, 8, 'fill="#8794aa"')}${box(x + 1.5, y, 49, 46, 8, 'fill="url(#machine-cap)"')}${box(x + 5.5, y + 2.5, 41, 38, 6, 'fill="#fff" fill-opacity=".75"')}<text x="${x + 26}" y="${y + 31}" font-size="27" font-weight="700" text-anchor="middle" fill="#10151c">${key}</text></g>`;
}).join("");

const SOCKETS = COLUMNS.map((x, part) => `
  ${box(x - 53 + 3, 364, 106, 22, 5, 'fill="#050b1a" opacity=".5"')}${box(x - 53, 361, 106, 21, 5, 'fill="#26334d"')}${box(x - 52, 362, 104, 19, 4, 'fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.4"')}
  ${lit(x + 39, 371.5, `data-lamp="${part}"`)}`).join("");

/** Where each ribbon goes into its part. */
const PLUGS = COLUMNS.map((x) =>
  `${box(x - 28, 501, 62, 17, 3, 'fill="#050b1a" opacity=".4"')}${box(x - 30, 498, 60, 17, 3, 'fill="#1b2539"')}${box(x - 30, 498, 60, 13, 3, 'fill="url(#o-dark)"')}${box(x - 29, 499, 58, 11, 2, 'fill="none" stroke="#fff" stroke-opacity=".3"')}`).join("");

/** A driver, about its own upper left corner: contacts on top, and a light that shows when something is in it. */
const DRIVER_FACE = `
  ${Array.from({ length: 7 }, (_, i) => box(12 + i * 12, 0, 8, 22, 1.5, 'fill="url(#o-tube)"')).join("")}
  ${slab(1, 14, 100, 72, 8, 4, "#07275f", "url(#machine-blue)")}
  <path d="M10 20H92" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>
  <text x="51" y="52" font-size="21" font-weight="600" text-anchor="middle" fill="#fff">driver</text>
  ${box(14, 65, 74, 9, 4.5, 'fill="#061b45"')}${box(16, 67, 70, 5, 2.5, 'class="machine-glow" data-glow fill="#d6e6ff"')}`;

const card = (name: string): string => {
  const [w, h] = [CARD.width, CARD.height];
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false">
    ${box(6, 6, w - 4, h - 4, 6, 'fill="#030814" opacity=".45"')}${box(2.5, 3, w - 4, h - 4, 6, 'fill="#8794aa"')}${box(0, 0, w - 3, h - 4, 6, 'fill="#fbfcfe"')}
    <path d="M6 0H12V${h - 4}H6Q0 ${h - 4} 0 ${h - 10}V6Q0 0 6 0Z" class="machine-strip"/>
    ${box(0.5, 0.5, w - 4, h - 5, 5.5, 'fill="none" stroke="#5f6d85" stroke-opacity=".5"')}<text x="${(w + 9) / 2}" y="29" font-size="20.5" font-weight="600" text-anchor="middle" fill="#10151c">${name}</text></svg>`;
};

const pushes: ReadonlyArray<readonly [string, number, string]> = [
  ["disk", DISK, "Read a block from the disk"],
  ["packet", NETWORK, "Let a packet come in from the network"],
  ["clock", CLOCK, "Hurry the clock for a moment"],
];
const area = (x: number, y: number, w: number, h: number): string => `style="--x: ${x}; --y: ${y}; --bw: ${w}; --bh: ${h}"`;

const MARKUP = `
${layer(BASE, "machine-base")}
${layer(`<g data-ribbons fill="none"></g>${PLUGS}${CAPS}<g class="machine-letters" font-size="26">${Array.from({ length: SCREEN_ROWS }, (_, i) => `<text data-line x="${SX - 41}" y="${TOP + 32 + i * 25}"></text>`).join("")}</g>${box(242, 341.5, 156, 3, 1.5, 'data-done class="machine-done"')}
  ${lit(NX + 42, TOP + 22, "data-link")}${lit(SX + 39, TOP + 101.5, "data-power")}`)}
<div class="object-part machine-platter"></div>
<svg class="object-part machine-face" data-platter viewBox="-44 -44 88 88" aria-hidden="true" focusable="false"><g fill="none" stroke="#1450c8" stroke-opacity=".7" stroke-width="4"><path d="M0-36A36 36 0 0 1 33-14"/><path d="M-27 7A28 28 0 0 0-6 27"/><path d="M-36-8A37 37 0 0 1-24-28"/></g><circle r="15" fill="url(#o-steel)"/><circle r="14.4" fill="none" stroke="#42506a" stroke-width="1.2"/><g fill="#182236"><circle cy="-9" r="2"/><circle cx="7.8" cy="4.5" r="2"/><circle cx="-7.8" cy="4.5" r="2"/></g><circle r="4" fill="url(#o-dark)"/></svg>
<svg class="object-part machine-arm" data-arm viewBox="-60 -14 74 28" aria-hidden="true" focusable="false"><path d="M4-9L-54-2.5V2.5L4 9Z" fill="#050b1a" opacity=".4" transform="translate(3 4)"/><path d="M4-9L-54-2.5V2.5L4 9Z" fill="url(#o-steel)" stroke="#46536b" stroke-width="1"/><circle r="10" fill="url(#o-dome)" stroke="#46536b"/><circle r="4" fill="url(#o-dark)"/></svg>
<svg class="object-part machine-hand" data-hand viewBox="-10 -44 20 60" aria-hidden="true" focusable="false"><path d="M-2.4 12L-1.4-36H1.4L2.4 12Z" fill="#050b1a" opacity=".3" transform="translate(2 2)"/><path d="M-2.6 12L-1.4-36H1.4L2.6 12Z" fill="#0b57c9"/><circle r="6" fill="url(#o-dark)"/></svg>
${layer(COLUMNS.map((x, i) => (i === CLOCK ? `<circle class="machine-off" data-off cx="${x}" cy="${TOP + 56}" r="55"/>` : box(x - SIDE / 2, TOP, SIDE, SIDE, 11, 'class="machine-off" data-off'))).join(""))}
<div class="object-part machine-flash" data-flash></div>
${PARTS.map((name, i) => `<button type="button" class="machine-driver" data-driver aria-pressed="true" ${area((COLUMNS[i] ?? 0) - 52, DRIVER.top - 6, 104, 94)}><svg viewBox="0 0 104 94" aria-hidden="true" focusable="false">${DRIVER_FACE}</svg><span class="visually-hidden">${name} driver plugged in</span></button>`).join("")}
<div class="machine-signals" data-signals aria-hidden="true"></div>
${layer(SOCKETS)}
${KEYS.map((key, i) => `<button type="button" class="machine-push" data-key ${area(keyAt(i).x - 1.5, keyAt(i).y - 1.5, 55, 55)}><span class="visually-hidden">Press the key ${key}</span></button>`).join("")}
${pushes.map(([what, part, name]) => `<button type="button" class="machine-push" data-push="${what}" ${area((COLUMNS[part] ?? 0) - SIDE / 2, TOP, SIDE, SIDE)}><span class="visually-hidden">${name}</span></button>`).join("")}
${JOBS.map((job) => `<button type="button" class="machine-card" data-card>${card(job.name)}<span class="visually-hidden">${job.name} card. A press or the left and right arrows move it to another lane.</span></button>`).join("")}`;

/** What a signal looks like, about its own middle. */
const LOOKS: Record<Signal, (letter: string) => string> = {
  letter: (letter) => `${box(-15, -14, 34, 34, 7, 'fill="#050b1a" opacity=".45"')}${box(-17, -17, 34, 34, 7, 'fill="#fbfcfe" stroke="#1f6bdc" stroke-width="3"')}<text y="8" font-size="25" font-weight="700" text-anchor="middle" fill="#10151c">${letter}</text>`,
  echo: (letter) => LOOKS.letter(letter),
  request: () => `<circle r="13" fill="#7fb0ff" opacity=".4"/><circle r="8.5" fill="#1f6bdc" stroke="#fff" stroke-width="3"/>`,
  block: () => `${box(-23, -13, 50, 34, 5, 'fill="#050b1a" opacity=".45"')}${box(-23, -14, 50, 32, 5, 'fill="#07275f"')}${box(-26, -17, 50, 32, 5, 'fill="url(#machine-blue)" stroke="#fff" stroke-width="2"')}<text x="-1" y="6" font-size="20" font-weight="700" text-anchor="middle" fill="#fff">512</text>`,
  packet: () => `${box(-20, -11, 46, 32, 4, 'fill="#050b1a" opacity=".45"')}${box(-23, -15, 46, 32, 4, 'fill="#eef2f8" stroke="#1f6bdc" stroke-width="2.5"')}<path d="M-22-13L-3 3Q0 5 3 3L22-13" fill="none" stroke="#1f6bdc" stroke-width="3" stroke-linejoin="round"/>`,
  tick: () => `<circle r="9" fill="#7fb0ff" opacity=".45"/><circle r="5.5" fill="#fff" stroke="#1f6bdc" stroke-width="3"/>`,
};

/** Something on its way between a part and the processor. */
interface Going {
  readonly what: Signal;
  readonly letter: string;
  readonly mine: boolean;
  readonly way: Route;
  readonly el: HTMLElement;
  gone: number;
  /** How long it still waits in the driver. */
  rests: number;
  /** It has met the gap, or has arrived: how long it takes to be gone, 1 to 0. */
  fades: number;
  lost: boolean;
}

export const machine: ObjectKind = {
  width: 640,
  height: HEIGHT,
  label: "Illustration: an opened-up computer. A keyboard, a screen, a disk, a network card and a clock, each with a driver to the kernel, and work waiting in four lanes above it.",
  markup: MARKUP,
  run(stage) {
    const drivers = stage.findAll<HTMLButtonElement>("[data-driver]");
    const cards = stage.findAll<HTMLButtonElement>("[data-card]");
    const keyButtons = stage.findAll<HTMLButtonElement>("[data-key]");
    const caps = stage.findAll<SVGElement>("[data-cap]");
    const glows = stage.findAll<SVGElement>("[data-glow]");
    const lamps = stage.findAll<SVGElement>("[data-lamp]");
    const covers = stage.findAll<SVGElement>("[data-off]");
    const lines = stage.findAll<SVGTextElement>("[data-line]");
    const link = stage.find<SVGElement>("[data-link]");
    const power = stage.find<SVGElement>("[data-power]");
    const done = stage.find<SVGElement>("[data-done]");
    const platter = stage.find<SVGElement>("[data-platter]");
    const arm = stage.find<SVGElement>("[data-arm]");
    const clockHand = stage.find<SVGElement>("[data-hand]");
    const lights = stage.find<HTMLElement>("[data-flash]");
    const signals = stage.find<HTMLElement>("[data-signals]");
    const ribbons = stage.find<SVGGElement>("[data-ribbons]");
    ribbons.innerHTML = COLUMNS.map(() => `<g><path stroke="#050b1a" stroke-opacity=".45" stroke-width="40" transform="translate(4 4)"/><path stroke="#2a4f9c" stroke-width="40"/><path stroke="#7f9fdd" stroke-opacity=".55" stroke-width="2" transform="translate(-13 0)"/><path stroke="#7f9fdd" stroke-opacity=".55" stroke-width="2" transform="translate(-4.5 0)"/><path stroke="#7f9fdd" stroke-opacity=".55" stroke-width="2" transform="translate(4.5 0)"/><path stroke="#7f9fdd" stroke-opacity=".55" stroke-width="2" transform="translate(13 0)"/></g>`).join("");
    const ribbon = (Array.from(ribbons.children) as Element[]).map((one) => Array.from(one.children));

    let quiet = 0;
    let wait = 0.5;
    /** Things to do a little later. */
    let later: Array<{ in: number; mine: boolean; run: () => void }> = [];
    const after = (seconds: number, mine: boolean, run: () => void): void => {
      later.push({ in: seconds, mine, run });
    };

    // ---- the drivers ----
    /** Whether a visitor has pulled it out, and where it is, counted from its socket. */
    const out = PARTS.map(() => false);
    const seat = PARTS.map(() => ({ x: new Spring(0, 260, 22), y: new Spring(0, 260, 22) }));
    const glow = PARTS.map(() => 0);
    const loose = (part: number): boolean => {
      const at = seat[part];
      return at !== undefined && Math.hypot(at.x.x, at.y.x) > LOOSE;
    };

    // ---- the signals ----
    let going: Going[] = [];
    let text = "hello";
    let written = false;
    let flash = 0;
    let boost = 0;
    const press = KEYS.map(() => 0);

    const send = (what: Signal, part: number, up: boolean, mine: boolean, letter = ""): void => {
      const el = document.createElement("div");
      el.className = "object-part machine-signal";
      el.innerHTML = `<svg viewBox="-32 -32 64 64" focusable="false">${LOOKS[what](letter.toLowerCase())}</svg>`;
      el.style.opacity = "0";
      signals.append(el);
      going.push({ what, letter, mine, way: route(part, up), el, gone: 0, rests: what === "packet" ? KEPT : 0, fades: 1, lost: false });
    };
    const land = ({ what, letter, mine }: Going): void => {
      if (what !== "echo" && what !== "request") flash = 1;
      if (what === "letter") after(0.12, mine, () => send("echo", SCREEN, false, mine, letter));
      else if (what === "request") {
        boost = 1;
        after(0.45, mine, () => send("block", DISK, true, mine));
      } else {
        if (what === "echo") {
          text = kept(text + letter.toLowerCase());
          written = false;
        }
        // Of the clock it is said when it is pressed. Each tick would talk over what the visitor does next.
        if (mine && what !== "tick") stage.say(arrived(what, letter));
      }
    };

    const key = (which: number, mine: boolean): void => {
      press[which] = 1;
      send("letter", KEYBOARD, true, mine, KEYS[which] ?? "");
    };
    const read = (mine: boolean): void => send("request", DISK, false, mine);
    const packet = (mine: boolean): void => send("packet", NETWORK, true, mine);

    // ---- the clock ----
    let turned = 0;
    const hand = new Spring(0, 500, 26);
    let untilTick = 0.4;
    let hurried = 0;
    const tick = (mine: boolean): void => {
      turned += 1;
      hand.to = (turned * TAU) / 12;
      send("tick", CLOCK, true, mine);
    };

    // ---- the work ----
    const queue = emptyQueue();
    const at = JOBS.map((job) => ({ x: new Spring(LANE_AT[job.lane] ?? 0, 190, 23), y: new Spring(100, 190, 23), size: new Spring(1, 240, 22) }));
    /** The card on the processor, how long it takes, and how much of that is over. */
    let working: { job: number; long: number; age: number } | null = { job: 0, long: 2.2, age: 0.8 };
    /** How long each card is still away, once its work is done. */
    const away = JOBS.map(() => 0);
    let rest = 0;
    /** The card a visitor moved last: they want to know when its turn comes. */
    let awaited: number | null = null;
    /** The card in a visitor's hand. */
    let held: { job: number; x: number; y: number; from: Point; moved: boolean } | null = null;
    JOBS.forEach((job, i) => {
      if (i !== working?.job) add(queue, i, job.lane);
    });
    const settle = (): void =>
      queue.forEach((lane, which) => lane.forEach((job, place) => {
        const spring = at[job];
        if (!spring) return;
        spring.x.to = LANE_AT[which] ?? 0;
        spring.y.to = cardAt(place, lane.length);
        spring.size.to = 1;
      }));
    const jump = (job: number): void => {
      const spring = at[job];
      if (!spring) return;
      for (const one of [spring.x, spring.y]) {
        one.x = one.to;
        one.v = 0;
      }
    };
    /** On to the processor. */
    const lay = (job: number): void => {
      const spring = at[job];
      if (!spring) return;
      spring.x.to = DESK.x;
      spring.y.to = DESK.y;
    };
    settle();
    lay(0);
    JOBS.forEach((_, i) => jump(i));

    /** The visitor takes part: whatever the machine was made to do by itself stops here. */
    const takePart = (): void => {
      quiet = QUIET;
      later = later.filter((one) => one.mine);
      stage.touched();
    };
    /** Paused, a signal still goes on to its end. */
    const doing = (): boolean =>
      later.some((one) => one.mine) || going.some((one) => one.mine) || held !== null || drag !== null || hurried > 0;

    keyButtons.forEach((button, which) => button.addEventListener("click", () => {
      takePart();
      key(which, true);
      stage.touched();
    }));
    stage.findAll<HTMLButtonElement>("[data-push]").forEach((button) => button.addEventListener("click", () => {
      takePart();
      const what = button.dataset["push"];
      if (what === "disk") read(true);
      else if (what === "packet") packet(true);
      else {
        hurried = loose(CLOCK) ? 0 : 8;
        untilTick = FAST;
        if (hurried > 0) stage.say(arrived("tick"));
        tick(true);
      }
      stage.touched();
    }));

    // A driver: a press or a pull takes it out, and another puts it back.
    let drag: { part: number; from: Point; x: number; y: number; moved: boolean } | null = null;
    let dragged = false;
    const plug = (part: number, isOut: boolean): void => {
      const [button, place] = [drivers[part], seat[part]];
      if (!button || !place) return;
      const changed = out[part] !== isOut;
      out[part] = isOut;
      place.x.to = 0;
      place.y.to = isOut ? OUT : 0;
      button.setAttribute("aria-pressed", String(!isOut));
      if (changed) stage.say(plugged(part, isOut));
    };
    drivers.forEach((button, part) => {
      const place = seat[part];
      if (!place) return;
      button.addEventListener("click", (event) => {
        if (dragged && event.detail !== 0) return;
        takePart();
        plug(part, out[part] !== true);
        stage.touched();
      });
      stage.hold({
        grip: button,
        button,
        down(from) {
          dragged = false;
          if (!drag) drag = { part, from, x: place.x.x, y: place.y.x, moved: false };
        },
        move(to) {
          if (drag?.part !== part) return;
          const [x, y] = [to.x - drag.from.x, to.y - drag.from.y];
          if (!drag.moved && Math.hypot(x, y) < DRAGGED) return;
          if (!drag.moved) takePart();
          drag.moved = dragged = true;
          place.x.x = place.x.to = clamp(drag.x + x, -46, 46);
          place.y.x = place.y.to = clamp(drag.y + y, -2, 62);
          place.x.v = place.y.v = 0;
          if (stage.calm) draw();
        },
        up(gone) {
          if (drag?.part !== part) return;
          const { moved } = drag;
          drag = null;
          if (!moved) return;
          takePart();
          // It is held by its socket until it is well away from it, and caught again close to it.
          const far = Math.hypot(place.x.x, place.y.x);
          plug(part, gone ? out[part] === true : far > (out[part] ? 20 : 14));
        },
        press() {},
        nudge(_, y) {
          if (y === 0) return;
          takePart();
          plug(part, y > 0);
        },
      });
    });

    // A card: a press or an arrow moves it a lane, or it is carried there.
    const put = (job: number, lane: number): void => {
      takePart();
      if (laneOf(queue, job) < 0) {
        stage.say(working?.job === job ? `The processor is busy with ${JOBS[job]?.name}.` : `${JOBS[job]?.name} is done for now. It comes back.`);
        return;
      }
      move(queue, job, lane);
      awaited = job;
      settle();
      stage.say(placed(queue, job));
      stage.touched();
    };
    cards.forEach((button, job) => {
      const spring = at[job];
      if (!spring) return;
      button.addEventListener("click", (event) => {
        if (dragged && event.detail !== 0) return;
        put(job, pressed(Math.max(0, laneOf(queue, job))));
      });
      stage.hold({
        grip: button,
        button,
        down(from) {
          dragged = false;
          if (!held && laneOf(queue, job) >= 0) held = { job, x: spring.x.x, y: spring.y.x, from, moved: false };
        },
        move(to, finger) {
          if (held?.job !== job) return;
          const [x, y] = [to.x - held.from.x, to.y - held.from.y];
          // A finger that goes up or down is scrolling the page.
          if (!held.moved && (Math.hypot(x, y) < DRAGGED || (finger && Math.abs(y) > Math.abs(x)))) return;
          if (!held.moved) takePart();
          held.moved = dragged = true;
          spring.x.x = clamp(held.x + x, 74, 566);
          spring.y.x = clamp(held.y + y, 30, 330);
          spring.x.v = spring.y.v = 0;
          if (stage.calm) draw();
        },
        up(gone) {
          if (held?.job !== job) return;
          const { moved } = held;
          held = null;
          if (!moved) return;
          const lane = gone ? null : laneAt(spring.x.x, spring.y.x);
          if (lane !== null) put(job, lane);
          else takePart();
        },
        press() {},
        nudge(x, y) {
          const lane = laneOf(queue, job);
          put(job, lane < 0 ? 0 : clamp(lane + (x || y), 0, LANES.length - 1));
        },
      });
    });

    stage.say(HINT);

    /** What goes on when nobody touches anything. */
    const story = (): void => {
      const which = Math.random();
      if (which < 0.45) {
        let when = 0;
        WORD.forEach((letter) => {
          after(when, false, () => key(letter, false));
          when += between(0.32, 0.75);
        });
        wait = when + between(1.2, 2.6);
      } else {
        if (which < 0.75) packet(false);
        else read(false);
        wait = between(1.8, 3.4);
      }
    };

    const work = (dt: number): void => {
      away.forEach((left, job) => {
        if (left <= 0) return;
        // A card that has the keyboard's attention does not stay away.
        const soon = document.activeElement === cards[job] ? Math.min(left, 0.5) : left;
        away[job] = Math.max(0, soon - dt);
        if (away[job] !== 0) return;
        add(queue, job, JOBS[job]?.lane ?? 0);
        settle();
        jump(job);
      });
      if (working) {
        working.age += dt;
        if (working.age < working.long) return;
        const spring = at[working.job];
        if (spring) spring.size.to = 0;
        away[working.job] = between(2.5, 5);
        working = null;
        rest = 0.3;
      } else if ((rest -= dt) <= 0) {
        const job = take(queue, held?.job);
        if (job === null) return;
        working = { job, long: between(1.7, 2.6), age: -0.35 };
        if (awaited === job) {
          if (quiet > 0) stage.say(`It is ${JOBS[job]?.name}’s turn. The processor has taken the card.`);
          awaited = null;
        }
        settle();
        lay(job);
      }
    };

    let turn = 0;
    let reach = 0;
    const seen = { rows: "", ribbons: PARTS.map(() => "") };

    const draw = (): void => {
      const unit = stage.el.clientWidth / 640;
      const move2 = (x: number, y: number): string => `translate(${(x * unit).toFixed(2)}px, ${(y * unit).toFixed(2)}px)`;
      platter.style.transform = `rotate(${turn.toFixed(3)}rad)`;
      arm.style.transform = `rotate(${(0.34 + reach * 0.16).toFixed(3)}rad)`;
      clockHand.style.transform = `rotate(${hand.x.toFixed(3)}rad)`;
      press.forEach((down, i) => {
        const by = `translate(0 ${(down * 4).toFixed(1)})`;
        if (caps[i]?.getAttribute("transform") !== by) caps[i]?.setAttribute("transform", by);
      });

      seat.forEach((place, part) => {
        const [x, y, off] = [place.x.x, place.y.x, loose(part)];
        const button = drivers[part];
        if (button) button.style.transform = `${move2(x, y)} rotate(${(clamp(y / OUT, 0, 1) * (part % 2 ? 3.5 : -3.5) + x * 0.08).toFixed(2)}deg)`;
        lamps[part]?.classList.toggle("is-on", !off);
        lamps[part]?.classList.toggle("is-wrong", off);
        covers[part]?.classList.toggle("is-shown", off);
        glows[part]?.style.setProperty("opacity", (off ? 0 : (glow[part] ?? 0)).toFixed(2));
        // The ribbon hangs from the driver to its part, wherever the driver is.
        const column = COLUMNS[part] ?? 0;
        const [top, end] = [DRIVER.bottom - 8 + y, TOP + 4];
        const slack = (top + end) / 2;
        const d = `M${(column + x).toFixed(1)} ${top.toFixed(1)}C${(column + x).toFixed(1)} ${slack.toFixed(1)} ${column} ${slack.toFixed(1)} ${column} ${Math.max(end, top + 1).toFixed(1)}`;
        if (d !== seen.ribbons[part]) {
          seen.ribbons[part] = d;
          ribbon[part]?.forEach((path) => path.setAttribute("d", d));
        }
      });
      power.classList.toggle("is-on", !loose(SCREEN));
      link.classList.toggle("is-on", !loose(NETWORK) && (stage.calm || stage.t % 0.9 < 0.6));

      const cursor = stage.calm || stage.t % 1.1 < 0.62 ? "\u2588" : "";
      const rows = loose(SCREEN) ? [] : shown(text);
      const all = `${rows.join("|")}${rows.length ? cursor : ""}`;
      if (!written || all !== seen.rows) {
        written = true;
        seen.rows = all;
        lines.forEach((line, i) => {
          line.textContent = (rows[i] ?? "") + (rows.length > 0 && i === rows.length - 1 ? cursor : "");
        });
      }

      for (const one of going) {
        const place = placeAlong(one.way.points, one.gone);
        const size = clamp(Math.min(one.gone / 14, 1), 0.2, 1) * (one.lost ? 1 : one.fades);
        one.el.style.opacity = clamp(one.fades * 2, 0, 1).toFixed(2);
        one.el.style.transform = `${move2(place.x, place.y)} scale(${size.toFixed(2)})`;
        one.el.classList.toggle("is-lost", one.lost);
      }

      const share = working ? clamp(working.age / working.long, 0, 1) : 0;
      done.setAttribute("transform", `translate(242 0) scale(${Math.max(0.001, share).toFixed(3)} 1) translate(-242 0)`);
      cards.forEach((button, job) => {
        const spring = at[job];
        if (!spring) return;
        const inHand = held?.job === job && held.moved;
        const size = Math.max(0, spring.size.x) * (inHand ? 1.06 : 1);
        const drift = laneOf(queue, job) < 0 || inHand || stage.calm ? 0 : Math.sin(stage.t * 1.3 + job * 1.7) * 1.2;
        button.style.transform = `${move2(spring.x.x - CARD.width / 2, spring.y.x - CARD.height / 2 + drift)} scale(${size.toFixed(3)})`;
        button.style.opacity = clamp(size * 1.6 - 0.2, 0, 1).toFixed(2);
        button.style.zIndex = inHand ? "3" : working?.job === job ? "2" : "";
        button.classList.toggle("is-working", working?.job === job);
        button.classList.toggle("is-away", (away[job] ?? 0) > 0);
      });
      lights.style.opacity = flash.toFixed(2);
    };

    return {
      lead: 3,
      step(real) {
        const dt = stage.calm ? real * HURRY : real;
        if (doing()) {
          quiet = QUIET;
          if (!stage.auto && !stage.calm) stage.touched();
        } else quiet -= dt;

        if (stage.auto) {
          if (quiet <= 0 && (wait -= dt) <= 0) story();
          work(dt);
        }

        // The clock. Without its driver it has nobody to tick for.
        if (hurried > 0 || (stage.auto && !loose(CLOCK))) {
          untilTick -= dt;
          if (untilTick <= 0) {
            const mine = hurried > 0;
            if (mine) hurried = loose(CLOCK) ? 0 : hurried - 1;
            untilTick = hurried > 0 ? FAST : TICK;
            tick(mine);
          }
        }

        const due = later.filter((one) => (one.in -= dt) <= 0);
        later = later.filter((one) => one.in > 0);
        due.forEach((one) => one.run());

        const busy = PARTS.map(() => 0);
        const now = going;
        going = [];
        for (const one of now) {
          const { way } = one;
          if (one.fades < 1) {
            one.fades -= dt * (one.lost ? 1.5 : 7);
          } else if (stopped(way, one.gone, loose(way.part))) {
            one.lost = true;
            one.fades = 0.99;
            if (one.mine) stage.say(lost(one.what, one.letter));
          } else {
            const inside = one.gone > way.from && one.gone < way.to;
            if (inside) busy[way.part] = 1;
            if (one.gone > (way.from + way.to) / 2 && one.rests > 0) one.rests -= dt;
            else one.gone += PACE * dt;
            if (one.gone >= way.long) {
              one.fades = 0.99;
              land(one);
            }
          }
          if (one.fades > 0) going.push(one);
          else one.el.remove();
        }
        glow.forEach((value, part) => {
          glow[part] = ease(value, busy[part] ?? 0, busy[part] ? 26 : 7, dt);
        });

        const running = !loose(DISK);
        boost = ease(boost, 0, 0.9, dt);
        if (!stage.calm) turn += running && (stage.auto || boost > 0.05) ? (2.6 + boost * 15) * dt : 0;
        reach = ease(reach, boost > 0.25 ? 1 : 0.4 * Math.sin(Math.floor(stage.t / 1.7) * 2.4), 9, dt);
        flash = ease(flash, 0, 6, dt);
        hand.step(real);
        press.forEach((down, i) => {
          press[i] = ease(down, 0, 9, dt);
        });
        seat.forEach((place, part) => {
          if (drag?.part === part && drag.moved) return;
          place.x.step(real);
          place.y.step(real);
        });
        at.forEach((spring, job) => {
          if (!(held?.job === job && held.moved)) {
            spring.x.step(real);
            spring.y.step(real);
          }
          spring.size.step(real);
        });
      },
      draw,
    };
  },
};
