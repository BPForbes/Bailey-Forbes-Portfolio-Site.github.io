/**
 * Flinstone's two kinds of storage as things you can touch: papers in two
 * folders, and a volume with room for 32 blocks. A paper that goes onto the
 * volume leaves a copy there, cut into blocks that are linked to each other.
 * What is true at any moment is in files-rules.ts; this file only shows it.
 *
 * Left alone, the papers stir, and now and then one of them moves, is stored or
 * is taken off the volume. As soon as a visitor takes part, only the visitor's
 * actions count.
 */
import {
  chainOf, CLUSTERS, clustersFor, count, describe, entryOf, FOLDERS, idleNext, PAPERS, perform, placeFor, START,
  type Act, type Desk, type Reply,
} from "./files-rules.js";
import { between, clamp, ease, Spring, type ObjectKind, type Point } from "./stage.js";

const [WIDTH, HEIGHT] = [640, 684];
/** After a visitor, how long before the desk goes about its own business again. */
const QUIET = 7;
/** How far a thing has to be pulled before it is a drag and not a press. */
const PULLED = 9;
/** A paper as it is drawn, and how large it is while it lies in a folder. */
const [WIDE, TALL, SMALL] = [256, 320, 0.54];
/** High enough above the folders to go in and out behind their fronts. */
const RAISED = 98;
/** The colour of each paper's head, of its pieces, and of the chain between them. */
const INK = ["#1f5fd0", "#0e7c78", "#8a3a8f"] as const;
const CHAIN = ["#9dbdf8", "#86d8d2", "#e2ace6"] as const;

/** The wells of the volume, eight to a row. */
const ROW = 8;
const wellAt = (cluster: number): Point => ({ x: 68 + (cluster % ROW) * 72, y: 424 + Math.floor(cluster / ROW) * 48 });
/** Where the volume begins, and the only place for each file's name plate. */
const VOLUME = 352;
const SLOT = [120, 320, 520] as const;
const PLATE = 605;
/** Where a copy of a paper comes apart on its way to the volume. */
const BREAK = { x: 320, y: 268 };
const rowsOf = (pieces: number): number => Math.ceil(pieces / 2);
/** The pieces of a file while they are together, two to a row, around a point. */
const pieceAt = (piece: number, of: number, { x, y }: Point): Point => {
  const alone = piece === of - 1 && of % 2 === 1;
  return { x: x + (alone ? 0 : piece % 2 ? 33 : -33), y: y + (Math.floor(piece / 2) - (rowsOf(of) - 1) / 2) * 40 };
};

interface Pose extends Point {
  readonly turn: number;
  readonly size: number;
}
const DESK_X = [97, 214, 330] as const;
const DESK_Y = [174, 165, 177] as const;
const DESK_TURN = [-1.6, 0.7, 1.4] as const;
const TEAM_X = 526;
const TEAM_TURN = [-1.2, 1.1, -0.6] as const;

/** Where a paper lies when nothing is done with it. */
function restOf(desk: Desk, file: number): Pose {
  if (!desk.inside[file]) return { x: DESK_X[file] ?? 0, y: DESK_Y[file] ?? 0, turn: DESK_TURN[file] ?? 0, size: SMALL };
  const held = desk.inside.filter(Boolean).length;
  const after = desk.inside.filter((yes, other) => yes && other > file).length;
  return { x: TEAM_X, y: 246 - after * 56 - (held === 1 ? 22 : 0), turn: TEAM_TURN[file] ?? 0, size: SMALL };
}

/** A paper's shadow is this many sheets, each a little wider: it has a soft edge without a filter. */
const SOFT = [10, 7, 4, 1, -2, -5] as const;

const paper = (file: number, kind: string): string => {
  const { name, bytes } = PAPERS[file] ?? { name: "", bytes: 0 };
  const sheet = `<rect width="${WIDE}" height="${TALL}" rx="7"`;
  const bars = [[124, 150], [152, 196], [180, 172], [208, 208], [236, 120]];
  return `
<svg class="object-part files-paper" ${kind}="${file}" viewBox="0 0 ${WIDE} ${TALL}" aria-hidden="true" focusable="false">
  <g data-shade>${SOFT.map((by) => `<rect x="${7 - by}" y="${9 - by}" width="${WIDE + by * 2}" height="${TALL + by * 2}" rx="${8 + Math.max(0, by)}" fill="#060c1a" opacity=".07"/>`).join("")}</g>
  <g transform="translate(4 4)">${sheet} fill="#8d9ab0"/></g><g transform="translate(2 2)">${sheet} fill="#dfe5ee"/></g>
  ${sheet} fill="url(#files-paper)"/>
  <path d="M0 60V7Q0 0 7 0H${WIDE - 7}Q${WIDE} 0 ${WIDE} 7V60Z" fill="${INK[file]}"/><path d="M0 60V7Q0 0 7 0H${WIDE - 7}Q${WIDE} 0 ${WIDE} 7V60Z" fill="url(#files-shine)"/>
  <text x="13" y="42" font-size="34.5" font-weight="600" fill="#fff">${name}</text>
  <text x="13" y="101" font-size="34" font-weight="500" fill="#10151c">${count(bytes, "byte")}</text>
  ${bars.map(([y, width]) => `<rect x="18" y="${y}" width="${width}" height="8" rx="4" fill="#a5b0c2"/>`).join("")}
  ${sheet} fill="none" stroke="url(#o-edge)" stroke-width="2"/>
</svg>`;
};

/** A block, drawn around its middle. */
const face = (file: number, piece: number): string => `
  <rect x="-25" y="-11" width="58" height="34" rx="5" fill="#040914" opacity=".5"/>
  <rect x="-29" y="-13" width="58" height="34" rx="5" fill="${INK[file]}"/><rect x="-29" y="-13" width="58" height="34" rx="5" fill="#050b1a" opacity=".5"/>
  <rect x="-29" y="-17" width="58" height="33" rx="5" fill="${INK[file]}"/><rect x="-29" y="-17" width="58" height="33" rx="5" fill="url(#files-shine)"/>
  <rect x="-28.2" y="-16.2" width="56.4" height="31.4" rx="4.4" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.4"/>
  <text y="7" font-size="21" font-weight="700" text-anchor="middle" fill="#fff">${piece + 1}</text>`;
const chip = (file: number, piece: number): string =>
  `<svg class="object-part files-chip" data-chip viewBox="-32 -20 66 44" aria-hidden="true" focusable="false">${face(file, piece)}</svg>`;

const layer = (inside: string, className = "", more = ""): string =>
  `<svg class="object-layer ${className}" ${more} viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true" focusable="false">${inside}</svg>`;

/** A card folder, its back with the tab and its front, from x to x + width. */
const back = (x: number, width: number, top: number, tab: number, fill: string): string => {
  const d = `M${x} 326V${top + 10}Q${x} ${top} ${x + 10} ${top}H${x + tab}L${x + tab + 16} ${top + 20}H${x + width - 10}Q${x + width} ${top + 20} ${x + width} ${top + 30}V326Z`;
  return `<path d="${d}" fill="#0a1222" opacity=".28" transform="translate(7 8)"/><path d="${d}" fill="#0f1c36" transform="translate(4 4)"/><path d="${d}" fill="#a9b7d0" transform="translate(1.6 -1.6)"/><path d="${d}" fill="url(#${fill})"/><path d="${d}" fill="none" stroke="url(#o-edge)" stroke-width="2"/>`;
};
const front = (x: number, width: number, top: number, fill: string, name: string): string => {
  const [a, b] = [x - 5, x + width + 5];
  const d = `M${x} ${top + 9}Q${x} ${top} ${x + 9} ${top}H${x + width - 9}Q${x + width} ${top} ${x + width} ${top + 9}L${b} 324Q${b} 334 ${b - 10} 334H${a + 10}Q${a} 334 ${a} 324Z`;
  return `
  <path d="${d}" fill="#060c1a" opacity=".16" transform="translate(11 12)"/><path d="${d}" fill="#060c1a" opacity=".26" transform="translate(6 7)"/>
  <path d="${d}" fill="#0c172e" transform="translate(3 4)"/><path d="${d}" fill="#c4cfe2" transform="translate(0 -2.5)"/>
  <g filter="url(#o-cast)"><path d="${d}" fill="url(#${fill})"/></g><path d="${d}" fill="none" stroke="url(#o-edge)" stroke-width="2.4"/>
  <path d="M${x + 12} ${top + 14}H${x + width - 12}" stroke="#fff" stroke-opacity=".16" stroke-width="2"/>
  <g transform="translate(${x + 20} ${top + 40})">
    <rect x="3" y="4" width="112" height="46" rx="6" fill="#050b1a" opacity=".4"/><rect width="112" height="46" rx="6" fill="url(#o-steel)"/><rect width="112" height="46" rx="6" fill="none" stroke="url(#o-edge)" stroke-width="1.6"/>
    <rect x="7" y="7" width="98" height="32" rx="2.5" fill="#26334d"/><rect x="8.5" y="9.5" width="96.5" height="29.5" rx="2" fill="url(#files-paper)"/><text x="56.5" y="32" font-size="24" font-weight="600" text-anchor="middle" fill="#10151c">${name}</text>
  </g>`;
};

const TRAY = `x="16" y="362" width="608"`;
const wells = Array.from({ length: CLUSTERS }, (_, cluster) => {
  const { x, y } = wellAt(cluster);
  return `<rect x="${x - 32}" y="${y - 19}" width="64" height="38" rx="7" fill="url(#files-rim)"/><rect x="${x - 30.5}" y="${y - 18}" width="61" height="35" rx="6" fill="#040812"/><rect x="${x - 27.5}" y="${y - 12.5}" width="58" height="29.5" rx="5" fill="url(#files-well)"/>`;
}).join("");

const PIECES = PAPERS.flatMap((one, file) => Array.from({ length: clustersFor(one.bytes) }, (_, piece) => ({ file, piece })));

/** The name plate of a file on the volume, drawn around its slot. */
const plate = (file: number): string => {
  const { name, bytes } = PAPERS[file] ?? { name: "", bytes: 0 };
  const x = (SLOT[file] ?? 0) - 91;
  return `
<g data-plate><rect x="${x + 3}" y="${PLATE + 4}" width="182" height="50" rx="5" fill="#0a1222" opacity=".4"/>
  <rect x="${x + 1}" y="${PLATE + 1.5}" width="182" height="50" rx="5" fill="#8d9ab0"/><rect x="${x}" y="${PLATE}" width="182" height="50" rx="5" fill="url(#files-paper)"/>
  <path d="M${x + 11} ${PLATE}V${PLATE + 50}H${x + 5}Q${x} ${PLATE + 50} ${x} ${PLATE + 45}V${PLATE + 5}Q${x} ${PLATE} ${x + 5} ${PLATE}Z" fill="${INK[file]}"/>
  <rect x="${x}" y="${PLATE}" width="182" height="50" rx="5" fill="none" stroke="url(#o-edge)" stroke-width="1.6"/>
  <text x="${x + 20}" y="${PLATE + 21}" font-size="19.5" font-weight="600" fill="#10151c">${name.toUpperCase()}</text>
  <text x="${x + 20}" y="${PLATE + 42}" font-size="18.5" fill="#10151c">${count(clustersFor(bytes), "block")}</text>
  <circle cx="${x + 165}" cy="${PLATE + 35}" r="10.5" fill="url(#files-grey)"/><path d="M${x + 161} ${PLATE + 31}l8 8m0-8l-8 8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
</g>`;
};

const MARKUP = `
${layer(`
  <defs>
    <linearGradient id="files-paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#f3f6fa"/><stop offset="1" stop-color="#d9e0ea"/></linearGradient>
    <linearGradient id="files-shine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".45" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#020817" stop-opacity=".3"/></linearGradient>
    <linearGradient id="files-card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d8cc6"/><stop offset=".4" stop-color="#46659f"/><stop offset="1" stop-color="#2b4475"/></linearGradient>
    <linearGradient id="files-card-in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4c6aa4"/><stop offset="1" stop-color="#1b2c50"/></linearGradient>
    <linearGradient id="files-rim" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#0a1120"/><stop offset=".5" stop-color="#2a3750"/><stop offset="1" stop-color="#93a3bf"/></linearGradient>
    <linearGradient id="files-well" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1424"/><stop offset="1" stop-color="#1f2b43"/></linearGradient>
    <linearGradient id="files-grey" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d8ba4"/><stop offset=".4" stop-color="#56637c"/><stop offset="1" stop-color="#364158"/></linearGradient>
    <linearGradient id="files-grey-in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5d6a83"/><stop offset="1" stop-color="#232c40"/></linearGradient>
  </defs>
  ${back(18, 392, 92, 118, "files-card-in")}${back(432, 188, 92, 76, "files-grey-in")}`, "files-back")}
${layer(`
  <rect ${TRAY} height="308" rx="16" fill="#060c1a" opacity=".16" transform="translate(9 9)"/><rect ${TRAY} height="308" rx="16" fill="#060c1a" opacity=".3" transform="translate(5 5)"/>
  <rect ${TRAY} height="310" rx="16" fill="#46536b"/><g filter="url(#o-cast)"><rect ${TRAY} height="308" rx="16" fill="url(#o-steel)"/></g><rect ${TRAY} height="308" rx="16" fill="none" stroke="url(#o-edge)" stroke-width="2.4"/>
  <text x="32" y="387" font-size="20" font-weight="600" fill="#10151c">volume</text><text x="608" y="387" font-size="20" font-weight="500" text-anchor="end" fill="#10151c">512 bytes in each block</text>
  <g filter="url(#o-hollow)"><rect x="26" y="397" width="588" height="198" rx="12" fill="url(#o-dark)"/></g><rect x="26" y="397" width="588" height="198" rx="12" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.4"/>
  ${wells}
  ${SLOT.map((x) => `<rect x="${x - 95}" y="${PLATE - 3}" width="190" height="57" rx="7" fill="#26334d" opacity=".55"/><path d="M${x - 91} ${PLATE + 54}H${x + 91}" stroke="#fff" stroke-opacity=".7" stroke-width="1.4"/>`).join("")}
  <path data-next class="files-next"/><g data-chains></g>`, "files-back")}
${layer(PAPERS.map((_, file) => plate(file)).join(""), "files-plates", "data-plates")}
${PIECES.map(({ file, piece }) => chip(file, piece)).join("")}
${PAPERS.map((_, file) => paper(file, "data-paper")).join("")}${PAPERS.map((_, file) => paper(file, "data-copy")).join("")}
${layer(front(18, 392, 202, "files-card", FOLDERS[0]) + front(432, 188, 222, "files-grey", FOLDERS[1]), "files-front")}
${layer(`<rect x="10" y="356" width="620" height="320" rx="20"/>`, "files-goal", "data-goal")}
${layer(`<rect x="422" y="84" width="208" height="260" rx="16"/>`, "files-goal", "data-goal")}
${layer(`<rect x="6" y="84" width="416" height="260" rx="16"/>`, "files-goal", "data-goal")}
<button type="button" class="files-button" data-look="desk" style="--x: 13; --y: 202; --bw: 402; --bh: 134"><span class="visually-hidden">Desk folder: what is in it</span></button>
<button type="button" class="files-button" data-look="team" style="--x: 427; --y: 222; --bw: 198; --bh: 114"><span class="visually-hidden">Team folder: what is in it</span></button>
<button type="button" class="files-button" data-look="volume" style="--x: 16; --y: 362; --bw: 608; --bh: 308"><span class="visually-hidden">Volume: how full it is</span></button>
${PAPERS.map((one, file) => `<button type="button" class="files-grip" data-grip="${file}"><span class="visually-hidden">${one.name}: put a copy on the volume, or take its copy off</span></button>`).join("")}
${PAPERS.map((one, file) => `<div class="files-take" data-take="${file}">${layer("<path/>")}<button type="button" class="files-button files-plate" style="--x: ${(SLOT[file] ?? 0) - 99}; --bw: 198"><span class="visually-hidden">Copy of ${one.name} on the volume: take it off, or put it there</span></button></div>`).join("")}`;

/** Something that is happening to a paper or its copy. */
interface Job {
  readonly reply: Reply;
  /** Where the file lay on the volume before. */
  readonly old: readonly number[];
  /** Where the copy comes apart: where the visitor let go of the paper, or above the folders. */
  readonly apart: Point;
  readonly visitor: boolean;
  t: number;
}

/** What a visitor has hold of: a paper, or a file's blocks and name plate. */
interface Hand {
  readonly file: number;
  readonly paper: boolean;
  readonly from: Point;
  at: Point;
  pulled: boolean;
}

class Mover {
  readonly x: Spring;
  readonly y: Spring;
  readonly turn = new Spring(0, 120, 15);
  readonly size = new Spring(SMALL, 150, 21);
  constructor(at: Point, stiffness: number, damping: number) {
    this.x = new Spring(at.x, stiffness, damping);
    this.y = new Spring(at.y, stiffness, damping);
  }
  aim(to: Pose): void {
    [this.x.to, this.y.to, this.turn.to, this.size.to] = [to.x, to.y, to.turn, to.size];
  }
  put(at: Pose): void {
    this.aim(at);
    for (const one of [this.x, this.y, this.turn, this.size]) {
      one.x = one.to;
      one.v = 0;
    }
  }
  step(dt: number): void {
    for (const one of [this.x, this.y, this.turn, this.size]) one.step(dt);
  }
}

/** A paper on the desk: which folder it belongs in, and whether it is out of it just now. */
interface Sheet {
  readonly move: Mover;
  inside: boolean;
  loose: boolean;
}

interface Piece {
  readonly file: number;
  readonly piece: number;
  readonly move: Mover;
  seen: number;
}

export const files: ObjectKind = {
  width: WIDTH,
  height: HEIGHT,
  label: "Illustration: a desk folder with three papers, a team folder, and a disk volume with 32 blocks. A copy of a paper on the volume is cut into linked blocks. On a paper, the right and left arrow keys change its folder, the down arrow puts a copy on the volume, and the up arrow takes it off.",
  markup: MARKUP,
  run(stage) {
    const svgs = (name: string): SVGElement[] => stage.findAll<SVGElement>(`[${name}]`);
    const [papers, copies, chips] = [svgs("data-paper"), svgs("data-copy"), svgs("data-chip")];
    const [goals, plates] = [svgs("data-goal"), svgs("data-plate")];
    const shades = papers.map((one) => one.querySelector<SVGElement>("[data-shade]"));
    const plateLayer = stage.find<SVGElement>("[data-plates]");
    const chains = stage.find<SVGElement>("[data-chains]");
    const next = stage.find<SVGElement>("[data-next]");
    const grips = stage.findAll<HTMLButtonElement>("[data-grip]");
    const takes = stage.findAll<HTMLElement>("[data-take]");
    const reach = takes.map((one) => one.querySelector<SVGElement>("path"));

    let desk = START;
    let job: Job | null = null;
    let hand: Hand | null = null;
    /** What was asked what it holds: it shows it for a moment. */
    let look: { what: string; t: number } | null = null;
    let quiet = 0;
    let wait = 0.9;
    let last: number | null = null;

    const sheets: Sheet[] = PAPERS.map((_, file) => ({ move: new Mover(restOf(desk, file), 150, 21), inside: false, loose: false }));
    sheets.forEach((sheet, file) => sheet.move.put(restOf(desk, file)));
    const pieces = PIECES.map(({ file, piece }): Piece => {
      const at = chainOf(desk, file)[piece];
      return { file, piece, move: new Mover(at === undefined ? BREAK : wellAt(at), 210, 23), seen: at === undefined ? 0 : 1 };
    });
    const flying = PAPERS.map(() => ({ move: new Mover(BREAK, 130, 23), seen: false }));
    /** How far each plate is from its slot, and how much of it is there. */
    const slips = PAPERS.map((_, file) => ({ x: new Spring(0, 210, 23), y: new Spring(0, 210, 23), seen: entryOf(desk, file) ? 1 : 0 }));

    const start = (act: Act, file: number, visitor: boolean, apart: Point = BREAK): Reply => {
      const reply = perform(desk, act, file);
      job = { reply, old: chainOf(desk, file), apart, visitor, t: 0 };
      desk = reply.desk;
      last = file;
      look = null;
      for (const one of flying) one.seen = false;
      return reply;
    };
    const act = (what: Act, file: number, apart?: Point): void => {
      quiet = QUIET;
      stage.say(start(what, file, true, apart).note);
    };
    /** What a plain press does: onto the volume, or off it if it is there. */
    const turn = (file: number): void => act(entryOf(desk, file) ? "free" : "store", file);

    for (const button of stage.findAll<HTMLButtonElement>("[data-look]")) {
      button.addEventListener("click", () => {
        const what = button.dataset["look"] as "desk" | "team" | "volume";
        quiet = QUIET;
        look = { what, t: 0 };
        stage.say(describe(desk, what));
        stage.touched();
      });
    }

    /** What letting go here would do, and which thing it is over. */
    const drop = ({ file, paper: sheet, at }: Hand): { act: Act; goal: number | null } | null => {
      const onVolume = at.y > VOLUME && at.y < HEIGHT && at.x > 0 && at.x < WIDTH;
      if (!sheet) return onVolume ? null : { act: "free", goal: null };
      if (onVolume) return { act: "store", goal: 0 };
      // Outside the frame there is nothing to put a paper on.
      if (at.x < 0 || at.x > WIDTH || at.y < 0 || at.y > HEIGHT) return null;
      const there = at.x > 424;
      return there === desk.inside[file] ? null : { act: "move", goal: there ? 1 : 2 };
    };
    /** A paper and a file on the volume are taken hold of in the same way. */
    const holding = (file: number, paper: boolean): { down(at: Point): void; move(at: Point): void; up(lost: boolean): void; press(): void } => ({
      down(at) {
        // One thing at a time: a second finger takes nothing.
        if (!hand) hand = { file, paper, from: at, at, pulled: false };
      },
      move(at) {
        if (hand?.file !== file || hand.paper !== paper) return;
        hand.at = at;
        if (hand.pulled || Math.hypot(at.x - hand.from.x, at.y - hand.from.y) < PULLED) return;
        // The place of a file that is not on the volume holds nothing to pull.
        if (!paper && !entryOf(desk, file)) return;
        hand.pulled = true;
        job = null;
        look = null;
        for (const one of flying) one.seen = false;
        const sheet = sheets[file];
        if (paper && sheet) sheet.loose = true;
      },
      up(lost) {
        const held = hand;
        if (held?.file !== file || held.paper !== paper) return;
        hand = null;
        quiet = QUIET;
        // A finger that went on to scroll the page has not pressed anything.
        if (lost) return;
        const to = held.pulled ? drop(held) : null;
        if (to) act(to.act, file, { x: clamp(held.at.x, 90, WIDTH - 90), y: clamp(held.at.y, BREAK.y, 480) });
        else if (!held.pulled && Math.hypot(held.at.x - held.from.x, held.at.y - held.from.y) < PULLED) turn(file);
      },
      press: () => turn(file),
    });
    const upDown = (file: number, y: number): void => {
      if (y > 0) act("store", file);
      else if (y < 0) act("free", file);
    };
    grips.forEach((grip, file) => {
      stage.hold({
        ...holding(file, true),
        grip,
        button: grip,
        nudge(x, y) {
          if (x !== 0 && x > 0 !== desk.inside[file]) act("move", file);
          else upDown(file, y);
        },
      });
    });
    takes.forEach((grip, file) => {
      const button = grip.querySelector("button");
      if (button) stage.hold({ ...holding(file, false), grip, button, nudge: (_, y) => upDown(file, y) });
    });

    stage.say("Press a paper to put a copy on the volume, or to take its copy off. You can also drag the papers and the blocks.");

    const well = (cluster: number): Pose => ({ ...wellAt(cluster), turn: 0, size: 1 });
    const together = (one: Piece, around: Point): Pose => ({
      ...pieceAt(one.piece, clustersFor(PAPERS[one.file]?.bytes ?? 0), around),
      turn: one.piece % 2 ? 4 : -4,
      size: 1,
    });
    const poseOf = (move: Mover): Pose => ({ x: move.x.x, y: move.y.x, turn: move.turn.x, size: move.size.x });
    /** The file whose blocks are in the visitor's hand. */
    const carried = (): Hand | null => (hand?.pulled && !hand.paper ? hand : null);

    /** Where each paper should be now. */
    const aimSheets = (dt: number): void => {
      sheets.forEach((sheet, file) => {
        const rest = restOf(desk, file);
        const move = sheet.move;
        const inside = desk.inside[file] === true;
        if (hand?.pulled && hand.paper && hand.file === file) {
          move.aim({ x: clamp(hand.at.x, 40, WIDTH - 40), y: clamp(hand.at.y, 40, HEIGHT - 40), turn: clamp(move.x.v / 90, -9, 9), size: SMALL * 1.06 });
        } else if (sheet.loose) {
          // Down into the folder only from right above it.
          move.aim({ ...rest, y: RAISED, turn: 0 });
          if (Math.abs(move.x.x - rest.x) < 9 && move.y.x < RAISED + 14 && move.y.x > RAISED - 40) {
            sheet.loose = false;
            sheet.inside = inside;
          }
        } else if (sheet.inside !== inside) {
          move.aim({ x: sheet.inside ? TEAM_X : (DESK_X[file] ?? 0), y: RAISED, turn: 0, size: SMALL });
          if (move.y.x < RAISED + 16) sheet.loose = true;
        } else {
          const fan = look?.what === FOLDERS[inside ? 1 : 0] && look.t > file * 0.09;
          const by = inside ? 0 : file - 1;
          move.aim(fan ? { x: rest.x + by * 10, y: rest.y - (inside ? 30 : 46), turn: inside ? rest.turn * 2 : by * 6, size: SMALL } : rest);
        }
        move.step(dt);
      });
    };

    /** The blocks of the files on the volume, their plates, and the copy that travels. */
    const aimPieces = (dt: number): void => {
      const { reply, t: time = 0, apart = BREAK } = job ?? {};
      const storing = reply?.ok && reply.act === "store" ? reply.file : -1;
      const freeing = reply?.ok && reply.act === "free" ? reply.file : -1;
      const held = carried();

      for (const one of pieces) {
        const to = chainOf(desk, one.file)[one.piece];
        let seen = to === undefined ? 0 : 1;
        if (one.file === held?.file) {
          one.move.aim(together(one, held.at));
          if (drop(held)) seen = 0.8;
        } else if (one.file === storing && time < 0.6) {
          seen = one.seen = 0;
        } else if (one.file === storing && time < 0.78 + one.piece * 0.09) {
          const at = together(one, apart);
          if (one.move.y.to !== at.y || one.move.x.to !== at.x) {
            one.move.put(at);
            one.seen = 1;
          }
        } else if (to !== undefined) one.move.aim(well(to));
        else if (one.file === freeing) {
          // One after another they come up from where they are, and are gone.
          const due = 0.01 + one.piece * 0.07;
          if (time < due) seen = one.seen;
          else if (time - dt < due) one.move.aim({ x: one.move.x.x, y: one.move.y.x - 36, turn: one.piece % 2 ? 9 : -9, size: 1 });
        }
        one.seen = ease(one.seen, seen, seen ? 30 : 9, dt);
        one.move.step(dt);
      }

      flying.forEach((one, file) => {
        one.seen = file === storing && time < 0.6;
        if (!one.seen) return;
        const from = sheets[file];
        if (from && time <= dt * 1.5) one.move.put(poseOf(from.move));
        one.move.aim({ ...apart, turn: 0, size: SMALL });
        one.move.step(dt);
      });

      slips.forEach((one, file) => {
        // A file that is stored again was there all the time.
        const there = entryOf(desk, file) !== undefined && !(file === storing && time < 1 && job?.old.length === 0);
        if (file === held?.file) {
          one.x.to = held.at.x - (SLOT[file] ?? 0);
          one.y.to = held.at.y + rowsOf(clustersFor(PAPERS[file]?.bytes ?? 0)) * 20 + 6 - PLATE;
        } else if (there) {
          one.x.to = one.y.to = 0;
          if (one.seen < 0.05) [one.x.x, one.x.v, one.y.x, one.y.v] = [0, 0, 16, 0];
        }
        one.seen = ease(one.seen, there ? 1 : 0, 12, dt);
        one.x.step(dt);
        one.y.step(dt);
      });
    };

    /** What belongs to the wells is only drawn again when it is another chain. */
    let drawn = "";
    const drawChains = (): void => {
      const storing = job?.reply.act === "store" && job.reply.ok ? job : null;
      const held = carried();
      /** The first few links of a chain of blocks. */
      const linksOf = (file: number, chain: readonly number[], shown: number): string[] =>
        chain.slice(1, Math.max(1, shown + 1)).map((to, i) => {
          const from = chain[i] ?? to;
          const [a, b] = [wellAt(from), wellAt(to)];
          // Side by side: straight across. If not, along the groove between two rows.
          const near = to === from + 1 && a.y === b.y;
          const groove = b.y < a.y ? a.y - 24 : a.y + 24;
          const by = near ? 0 : (file - 1) * 1.5;
          const d = near ? `M${a.x} ${a.y}H${b.x}` : `M${a.x + 14} ${a.y}V${groove + by}H${b.x - 14}V${b.y}`;
          return `<path class="files-link" d="${d}" stroke="#050a16" stroke-width="8.5"/><path class="files-link" d="${d}" stroke="${CHAIN[file]}" stroke-width="5" stroke-dasharray="8 2.6"/>`;
        });
      const links = PAPERS.flatMap((_, file) => {
        if (file === held?.file) return [];
        const chain = chainOf(desk, file);
        return linksOf(file, chain, file === storing?.reply.file ? Math.floor((storing.t - 1.2) / 0.1) : chain.length);
      });
      // Stored again: the old blocks stay until the new ones are there.
      const old = storing && storing.t < 1.8 ? storing.old : [];
      const olds = linksOf(storing?.reply.file ?? 0, old, old.length).concat(old.map((cluster, piece) => `<g transform="translate(${wellAt(cluster).x} ${wellAt(cluster).y})">${face(storing?.reply.file ?? 0, piece)}</g>`));
      const lines = links.concat(olds).join("");
      if (lines !== drawn) chains.innerHTML = drawn = lines;
    };
    const setPath = (el: SVGElement | null | undefined, d: string): void => {
      if (el && el.getAttribute("d") !== d) el.setAttribute("d", d);
    };
    const boxes = (clusters: readonly number[], width: number, height: number): string =>
      clusters.map(wellAt).map(({ x, y }) => `M${x - width / 2} ${y - height / 2}h${width}v${height}h${-width}z`).join("");

    const place = (el: HTMLElement | SVGElement | undefined, at: Pose, z: number): void => {
      if (!el) return;
      const unit = stage.el.clientWidth / WIDTH;
      el.style.transform = `translate(${(at.x * unit).toFixed(2)}px, ${(at.y * unit).toFixed(2)}px) rotate(${at.turn.toFixed(2)}deg) scale(${at.size.toFixed(4)})`;
      const layerOf = String(z);
      if (el.style.zIndex !== layerOf) el.style.zIndex = layerOf;
    };

    return {
      lead: 1.4,
      step(dt) {
        if (hand) quiet = QUIET;
        else quiet -= dt;
        // Once the visitor has stopped, the next thing does not keep anybody waiting.
        if (quiet > 0) wait = 0.3;
        if (stage.auto && !hand && quiet <= 0 && (wait -= dt) <= 0) {
          const [what, file] = idleNext(desk, last);
          start(what, file, false);
          wait = between(2.8, 6.4);
        }
        if (job) {
          job.t += dt;
          // Whatever a visitor started plays to its end, also while the rest is paused.
          if (job.visitor && job.t < 2.6 && !stage.calm) stage.touched();
        }
        if (look && (look.t += dt) > 2) look = null;
        aimSheets(dt);
        aimPieces(dt);
      },
      draw() {
        const t = stage.calm ? 0 : stage.t;
        const over = hand?.pulled ? drop(hand) : null;
        goals.forEach((goal, i) => goal.classList.toggle("is-on", over?.goal === i));
        setPath(next, hand && over?.act === "store" ? boxes(placeFor(desk, hand.file), 62, 36) : "");

        sheets.forEach((sheet, file) => {
          const pose = poseOf(sheet.move);
          const mine = hand?.paper === true && hand.file === file;
          const stir = stage.calm || mine ? 0 : sheet.loose ? 0.4 : 1;
          const live = {
            ...pose,
            x: pose.x + Math.sin(t * 0.7 + file * 2.1) * 1.4 * stir,
            y: pose.y + Math.sin(t * 1.15 + file * 1.7) * 3.4 * stir,
            turn: pose.turn + Math.sin(t * 0.85 + file * 2.6) * 0.9 * stir,
          };
          const z = mine ? 12 : sheet.loose ? 9 : 2 + file;
          place(papers[file], live, z);
          // Its button lies above everything it can be seen above, but under the folders' fronts.
          place(grips[file], live, sheet.loose ? 20 + z : 14 + file);
          shades[file]?.setAttribute("transform", sheet.loose ? "translate(9 12)" : "");
        });
        flying.forEach((one, file) => {
          const el = copies[file];
          if (el) el.style.visibility = one.seen ? "" : "hidden";
          if (one.seen) place(el, poseOf(one.move), 11);
        });

        // A small wave goes along each chain, in the order it is read.
        const wave = (t * 5) % 26;
        const shown = look?.what === "volume" ? look.t * 16 : null;
        pieces.forEach((one, i) => {
          const el = chips[i];
          if (!el) return;
          const flight = Math.abs(one.move.y.to - one.move.y.x) > 3 || Math.abs(one.move.x.to - one.move.x.x) > 3 || carried()?.file === one.file;
          const pose = poseOf(one.move);
          const from = one.piece + one.file * 7;
          const crest = stage.calm || flight ? 0 : shown === null ? Math.max(0, 1 - Math.abs(wave - from)) * 3.5 : Math.max(0, 1 - Math.abs(shown - from * 0.7) / 2) * 8;
          el.style.opacity = one.seen.toFixed(2);
          place(el, { ...pose, y: pose.y - crest }, flight || one.seen < 0.95 || pose.y < 395 ? 10 : 3);
        });
        slips.forEach((one, file) => {
          const el = plates[file];
          el?.setAttribute("transform", `translate(${one.x.x.toFixed(2)} ${one.y.x.toFixed(2)})`);
          if (el) el.style.opacity = one.seen.toFixed(2);
          setPath(reach[file], boxes(chainOf(desk, file), 72, 48));
        });
        plateLayer.classList.toggle("is-lifted", slips.some((one) => one.seen > 0.1 && one.y.x < -20));
        drawChains();
      },
    };
  },
};
