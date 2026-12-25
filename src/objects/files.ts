/**
 * Flinstone's file commands as things you can touch: a folder with three
 * papers, a second folder, and a volume with room for 32 clusters. A command
 * does to the things what it does to the files, and dragging a paper types the
 * command that does the same. What is true at any moment is in files-rules.ts;
 * this file only shows it.
 *
 * Left alone, the papers stir, and now and then a command runs by itself. As
 * soon as a visitor takes part, only the visitor's commands count.
 */
import {
  chainOf, CLUSTERS, clustersFor, entryOf, FOLDER, idleLine, lineFor, PAPERS, run, START, VERBS,
  type Desk, type Reply, type Verb,
} from "./files-rules.js";
import { between, clamp, ease, Spring, type ObjectKind, type Point } from "./stage.js";

const [WIDTH, HEIGHT] = [640, 652];
/** After a visitor, how long before the desk goes about its own business again. */
const QUIET = 7;
/** How far a paper has to be pulled before it is a drag and not a press. */
const PULLED = 9;
/** A paper as it is drawn, and how large it is while it lies in a folder. */
const [WIDE, TALL, SMALL] = [256, 320, 0.54];
/** High enough above the folders to go in and out behind their fronts. */
const RAISED = 98;
/** The colour of each paper's head, of its pieces, and of the chain between them. */
const INK = ["#1f5fd0", "#0e7c78", "#8a3a8f"] as const;
const CHAIN = ["#9dbdf8", "#86d8d2", "#e2ace6"] as const;

/** Where the clip sits: clear of the name, and of the paper that lies over this one. */
const CLIP = [166, 184, 234] as const;

/** The wells of the volume, eight to a row. */
const ROW = 8;
const wellAt = (cluster: number): Point => ({ x: 68 + (cluster % ROW) * 72, y: 424 + Math.floor(cluster / ROW) * 48 });
/** Where a copy of a paper comes apart on its way to the volume. */
const BREAK = { x: 320, y: 268 };
const pieceAt = (piece: number, of: number): Point => {
  const rows = Math.ceil(of / 2);
  const alone = piece === of - 1 && of % 2 === 1;
  return { x: BREAK.x + (alone ? 0 : piece % 2 ? 33 : -33), y: BREAK.y + (Math.floor(piece / 2) - (rows - 1) / 2) * 40 };
};

interface Pose extends Point {
  readonly turn: number;
  readonly size: number;
}
const DESK_X = [101, 207, 325] as const;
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
  const { name, lines } = PAPERS[file] ?? { name: "", lines: [] };
  const sheet = `<rect width="${WIDE}" height="${TALL}" rx="7"`;
  const bars = [[96, 150], [128, 196], [160, 172], [192, 208], [224, 120]];
  return `
<svg class="object-part files-paper" ${kind}="${file}" viewBox="0 0 ${WIDE} ${TALL}" aria-hidden="true" focusable="false">
  <g data-shade>${SOFT.map((by) => `<rect x="${7 - by}" y="${9 - by}" width="${WIDE + by * 2}" height="${TALL + by * 2}" rx="${8 + Math.max(0, by)}" fill="#060c1a" opacity=".07"/>`).join("")}</g>
  <g transform="translate(4 4)">${sheet} fill="#8d9ab0"/></g><g transform="translate(2 2)">${sheet} fill="#dfe5ee"/></g>
  ${sheet} fill="url(#files-paper)"/>
  <path d="M0 60V7Q0 0 7 0H${WIDE - 7}Q${WIDE} 0 ${WIDE} 7V60Z" fill="${INK[file]}"/><path d="M0 60V7Q0 0 7 0H${WIDE - 7}Q${WIDE} 0 ${WIDE} 7V60Z" fill="url(#files-shine)"/>
  <text x="13" y="42" font-size="34.5" font-weight="600" fill="#fff">${name}</text>
  <g data-bars>${bars.map(([y, width]) => `<rect x="18" y="${y}" width="${width}" height="8" rx="4" fill="#a5b0c2"/>`).join("")}</g>
  ${lines.map((_, line) => `<text data-word x="18" y="${106 + line * 46}" font-size="${line === 0 ? 27 : 25}" font-weight="${line === 0 ? 600 : 400}" fill="#10151c" xml:space="preserve"></text>`).join("")}
  ${sheet} fill="none" stroke="url(#o-edge)" stroke-width="2"/>
  <g data-clip transform="translate(${CLIP[file]} -20)" fill="none" stroke-linecap="round"><path d="M5 46V14A9 9 0 0 1 23 14V66A13 13 0 0 1-3 66V22" stroke="#0a1222" stroke-opacity=".45" stroke-width="6" transform="translate(3 4)"/><path d="M5 46V14A9 9 0 0 1 23 14V66A13 13 0 0 1-3 66V22" stroke="#4d5a72" stroke-width="6.5"/><path d="M5 46V14A9 9 0 0 1 23 14V66A13 13 0 0 1-3 66V22" stroke="#e9eef5" stroke-width="3.6"/></g>
</svg>`;
};

const chip = (file: number, piece: number, kind: string): string => `
<svg class="object-part files-chip" ${kind} viewBox="-32 -20 66 44" aria-hidden="true" focusable="false">
  <rect x="-25" y="-11" width="58" height="34" rx="5" fill="#040914" opacity=".5"/>
  <rect x="-29" y="-13" width="58" height="34" rx="5" fill="${INK[file]}"/><rect x="-29" y="-13" width="58" height="34" rx="5" fill="#050b1a" opacity=".5"/>
  <rect x="-29" y="-17" width="58" height="33" rx="5" fill="${INK[file]}"/><rect x="-29" y="-17" width="58" height="33" rx="5" fill="url(#files-shine)"/>
  <rect x="-28.2" y="-16.2" width="56.4" height="31.4" rx="4.4" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.4"/>
  <text y="7" font-size="21" font-weight="700" text-anchor="middle" fill="#fff">${piece + 1}</text>
</svg>`;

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

const SLOT = [120, 320, 520] as const;
const PIECES = PAPERS.flatMap((one, file) => Array.from({ length: clustersFor(one.bytes) }, (_, piece) => ({ file, piece })));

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
  ${back(18, 392, 92, 118, "files-card-in")}`, "files-back")}
${layer(back(432, 188, 92, 76, "files-grey-in"), "files-back", "data-team")}
<div class="files-shake" data-tray>
${layer(`
  <rect ${TRAY} height="280" rx="16" fill="#060c1a" opacity=".16" transform="translate(9 9)"/><rect ${TRAY} height="280" rx="16" fill="#060c1a" opacity=".3" transform="translate(5 5)"/>
  <rect ${TRAY} height="282" rx="16" fill="#46536b"/><g filter="url(#o-cast)"><rect ${TRAY} height="280" rx="16" fill="url(#o-steel)"/></g><rect ${TRAY} height="280" rx="16" fill="none" stroke="url(#o-edge)" stroke-width="2.4"/>
  <text x="32" y="387" font-size="20" font-weight="600" fill="#10151c">volume</text><text x="608" y="387" font-size="20" font-weight="500" text-anchor="end" fill="#10151c">512 bytes in each cluster</text>
  <g filter="url(#o-hollow)"><rect x="26" y="397" width="588" height="198" rx="12" fill="url(#o-dark)"/></g><rect x="26" y="397" width="588" height="198" rx="12" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.4"/>
  ${wells}
  ${SLOT.map((x) => `<rect x="${x - 95}" y="603" width="190" height="32" rx="6" fill="#26334d" opacity=".5"/><path d="M${x - 92} 634.5H${x + 92}" stroke="#fff" stroke-opacity=".7" stroke-width="1.4"/>`).join("")}
  <g data-chains></g>`)}
${layer(PAPERS.map((_, file) => `<g data-slip><rect x="${(SLOT[file] ?? 0) - 88}" y="608" width="180" height="26" rx="4" fill="#0a1222" opacity=".35"/><rect x="${(SLOT[file] ?? 0) - 90}" y="605.5" width="180" height="27" rx="4" fill="url(#files-paper)"/><rect x="${(SLOT[file] ?? 0) - 84}" y="611" width="16" height="16" rx="3.5" fill="${INK[file]}"/><text data-stored x="${(SLOT[file] ?? 0) + 8}" y="626" font-size="19.5" font-weight="600" text-anchor="middle" fill="#10151c"></text></g>`).join(""))}
</div>
${PIECES.map(({ file, piece }) => chip(file, piece, "data-chip")).join("")}${PIECES.map(({ file, piece }) => chip(file, piece, "data-twin")).join("")}
${PAPERS.map((_, file) => paper(file, "data-paper")).join("")}${PAPERS.map((_, file) => paper(file, "data-copy")).join("")}
${layer(front(18, 392, 202, "files-card", "desk"), "files-front")}
${layer(front(432, 188, 222, "files-grey", FOLDER), "files-front", "data-team")}
${layer(`<rect x="10" y="356" width="620" height="292" rx="20"/>`, "files-goal", "data-goal")}
${layer(`<rect x="422" y="84" width="208" height="260" rx="16"/>`, "files-goal", "data-goal")}
${layer(`<rect x="6" y="84" width="416" height="260" rx="16"/>`, "files-goal", "data-goal")}
<button type="button" class="files-button" data-open="dir" style="--x: 13; --y: 202; --bw: 402; --bh: 134"><span class="visually-hidden">Folder desk: list it with dir</span></button>
<button type="button" class="files-button" data-open="dir ${FOLDER}" style="--x: 427; --y: 222; --bw: 198; --bh: 114"><span class="visually-hidden">Folder ${FOLDER}: list it with dir</span></button>
<button type="button" class="files-button" data-open="diskput" style="--x: 16; --y: 362; --bw: 608; --bh: 282"><span class="visually-hidden">Volume: store the paper with the clip on it, with diskput</span></button>
${PAPERS.map((one, file) => `<button type="button" class="files-grip" data-grip="${file}" aria-pressed="false"><span class="visually-hidden">${one.name}: use the chosen command on it. The right arrow key moves it to ${FOLDER}, the left one back, and the down arrow key stores it on the volume.</span></button>`).join("")}`;

const CONTROLS = `
<div class="files-shell"><p><span class="files-prompt">shell&gt; </span><span data-line></span><i data-caret></i></p><pre data-out></pre></div>
<fieldset class="choices files-choices"><legend class="visually-hidden">Command to run</legend>
${VERBS.map((verb) => `<label class="choice"><input class="radio" type="radio" name="files-command" value="${verb}" autocomplete="off" /><span>${verb}</span></label>`).join("")}
</fieldset>`;

/** A command on its way: `t` is below zero while it is being typed. */
interface Job {
  readonly line: string;
  readonly before: Desk;
  readonly reply: Reply;
  readonly typing: number;
  readonly visitor: boolean;
  t: number;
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
  label: "Illustration: a folder with three papers, a second folder, and a disk volume with 32 clusters. A command moves them the way it works on files.",
  markup: MARKUP,
  controls: CONTROLS,
  run(stage) {
    const svgs = (name: string): SVGElement[] => stage.findAll<SVGElement>(`[${name}]`);
    const [papers, copies, chips, twins] = [svgs("data-paper"), svgs("data-copy"), svgs("data-chip"), svgs("data-twin")];
    const [team, goals, slips, stored] = [svgs("data-team"), svgs("data-goal"), svgs("data-slip"), svgs("data-stored")];
    const words = [...papers, ...copies].map((one) => Array.from(one.querySelectorAll<SVGElement>("[data-word]")));
    const parts = (name: string): Array<SVGElement | null> => papers.map((one) => one.querySelector<SVGElement>(`[${name}]`));
    const [bars, shades] = [parts("data-bars"), parts("data-shade")];
    const clips = [...papers, ...copies].map((one) => one.querySelector<SVGElement>("[data-clip]"));
    const chains = stage.find<SVGElement>("[data-chains]");
    const tray = stage.find<HTMLElement>("[data-tray]");
    const grips = stage.findAll<HTMLButtonElement>("[data-grip]");
    const radios = stage.findAll<HTMLInputElement>('[name="files-command"]');
    const typed = stage.find<HTMLElement>("[data-line]");
    const printed = stage.find<HTMLElement>("[data-out]");
    const caret = stage.find<HTMLElement>("[data-caret]");

    let desk = START;
    let job: Job | null = null;
    /** The paper a command is about, unless a visitor chooses another. */
    let chosen = 0;
    let command: Verb = "cat";
    /** What a command left on show until the next one: a paper to read, or a folder fanned out. */
    let reading: number | null = null;
    let fanned: "desk" | typeof FOLDER | null = null;
    let quiet = 0;
    let wait = 0.9;
    let last: Verb | null = null;

    const sheets: Sheet[] = PAPERS.map((_, file) => ({ move: new Mover(restOf(desk, file), 150, 21), inside: false, loose: false }));
    sheets.forEach((sheet, file) => sheet.move.put(restOf(desk, file)));
    const pieceOf = ({ file, piece }: { file: number; piece: number }): Piece => {
      const at = chainOf(desk, file)[piece];
      return { file, piece, move: new Mover(at === undefined ? BREAK : wellAt(at), 210, 23), seen: at === undefined ? 0 : 1 };
    };
    const pieces = PIECES.map(pieceOf);
    const doubles = PIECES.map((one) => ({ ...pieceOf(one), seen: 0 }));
    const flying = PAPERS.map(() => ({ move: new Mover(BREAK, 130, 23), seen: false, low: false }));
    const folder = new Spring(1, 130, 18);
    const slip = PAPERS.map((_, file) => new Spring(entryOf(desk, file) ? 1 : 0, 190, 20));
    /** How much of each paper's text is written, 0 to 1. */
    const written = PAPERS.map(() => 0);
    let jolt = 0;
    let shaken: "tray" | "team" | null = null;

    /** A paper in a visitor's hand. */
    let hand: { file: number; from: Point; at: Point; pulled: boolean } | null = null;

    const show = (line: string, letters: number, out: readonly string[] | null): void => {
      const text = line.slice(0, letters);
      if (typed.textContent !== text) typed.textContent = text;
      const below = out ? out.join("\n") : "";
      if (printed.textContent !== below) printed.textContent = below;
    };

    const start = (line: string, visitor: boolean): void => {
      const reply = run(desk, line);
      const typing = stage.calm ? 0.01 : visitor ? 0.35 : line.length * 0.045;
      job = { line, before: desk, reply, typing, visitor, t: -typing };
      desk = reply.desk;
      last = reply.verb;
      reading = null;
      fanned = null;
      for (const one of flying) one.seen = false;
      show(line, 0, null);
    };
    const act = (line: string): void => {
      quiet = QUIET;
      start(line, true);
      const about = job?.reply.file ?? null;
      if (about !== null) chosen = about;
      command = job?.reply.verb ?? command;
      for (const radio of radios) radio.checked = radio.value === command;
      grips.forEach((grip, file) => grip.setAttribute("aria-pressed", String(file === chosen)));
      stage.say(job?.reply.note ?? "");
      // On a small screen the drawing can be out of sight, and then it waits. The answer does not.
      const seen = stage.el.getBoundingClientRect();
      if (seen.bottom < 0 || seen.top > window.innerHeight) show(line, line.length, job?.reply.out ?? null);
      stage.touched();
    };
    /** The chosen command, on this paper. dir and the two about folders have no paper, so then it is read. */
    const use = (file: number): void => {
      const verb = command === "dir" || command === "mkdir" || command === "rmdir" ? "cat" : command;
      act(lineFor(desk, verb, file));
    };

    for (const radio of radios) {
      // Not "change": the same command can be run again.
      radio.addEventListener("click", () => act(lineFor(desk, radio.value as Verb, chosen)));
    }
    for (const button of stage.findAll<HTMLButtonElement>("[data-open]")) {
      button.addEventListener("click", () => {
        const line = button.dataset["open"] ?? "dir";
        act(line === "diskput" ? lineFor(desk, "diskput", chosen) : line);
      });
    }

    /** What letting go of the paper here would run, and which thing it is over. */
    const drop = (file: number, at: Point): { line: string; goal: number } | null => {
      // Outside the frame there is nothing to put it on.
      if (at.x < 0 || at.x > WIDTH || at.y < 0 || at.y > HEIGHT) return null;
      const inside = desk.inside[file] === true;
      if (at.y > 352) return { line: lineFor(desk, "diskput", file), goal: 0 };
      if (at.x > 424 && !inside && desk.folder) return { line: lineFor(desk, "mv", file), goal: 1 };
      if (at.x <= 424 && inside) return { line: lineFor(desk, "mv", file), goal: 2 };
      return null;
    };
    grips.forEach((grip, file) => {
      stage.hold({
        grip,
        button: grip,
        down(at) {
          hand = { file, from: at, at, pulled: false };
        },
        move(at) {
          if (!hand) return;
          hand.at = at;
          if (hand.pulled || Math.hypot(at.x - hand.from.x, at.y - hand.from.y) < PULLED) return;
          hand.pulled = true;
          job = null;
          reading = null;
          fanned = null;
          for (const one of flying) one.seen = false;
          const sheet = sheets[file];
          if (sheet) sheet.loose = true;
        },
        up(lost) {
          const held = hand;
          hand = null;
          quiet = QUIET;
          if (!held) return;
          // A finger that went on to scroll the page has not pressed anything.
          const to = lost ? null : held.pulled ? drop(file, held.at) : null;
          if (to) act(to.line);
          else if (held.pulled) show("", 0, null);
          else if (!lost) use(file);
        },
        press: () => use(file),
        nudge(x, y) {
          if (y > 0) act(lineFor(desk, "diskput", file));
          else if (y < 0) act(lineFor(desk, "cat", file));
          else if (x > 0 !== (desk.inside[file] === true)) act(lineFor(desk, "mv", file));
        },
      });
    });

    stage.say("Choose a command, or drag a paper. Commands use the paper with the clip.");
    grips[chosen]?.setAttribute("aria-pressed", "true");

    const well = (cluster: number): Pose => ({ ...wellAt(cluster), turn: 0, size: 1 });
    const apart = (one: { file: number; piece: number }): Pose => ({
      ...pieceAt(one.piece, clustersFor(PAPERS[one.file]?.bytes ?? 0)),
      turn: one.piece % 2 ? 4 : -4,
      size: 1,
    });
    const sheetPose = (file: number): Pose => {
      const move = sheets[file]?.move;
      return move ? { x: move.x.x, y: move.y.x, turn: move.turn.x, size: move.size.x } : restOf(desk, file);
    };

    /** The things a command does with papers: where each one should be now. */
    const aimSheets = (now: Desk, dt: number): void => {
      sheets.forEach((sheet, file) => {
        const rest = restOf(now, file);
        const move = sheet.move;
        let free: Pose | null = null;
        if (hand?.pulled && hand.file === file) free = { x: clamp(hand.at.x, 40, WIDTH - 40), y: clamp(hand.at.y, 40, HEIGHT - 40), turn: clamp(move.x.v / 90, -9, 9), size: SMALL * 1.06 };
        else if (reading === file) free = { x: 213, y: 184, turn: -1.4, size: 1 };
        else if (job && !job.reply.ok && job.reply.verb === "mv" && job.reply.file === file && job.t > 0 && job.t < 1)
          free = { x: TEAM_X, y: RAISED, turn: Math.sin(job.t * 22) * 4 * clamp(job.t - 0.5, 0, 0.5), size: SMALL };

        if (free) {
          if (!sheet.loose) {
            move.aim({ ...rest, x: sheet.inside ? TEAM_X : rest.x, y: RAISED, turn: 0 });
            if (move.y.x < RAISED + 16) sheet.loose = true;
          } else move.aim(free);
        } else if (sheet.loose) {
          // Down into the folder only from right above it.
          move.aim({ ...rest, y: RAISED, turn: 0 });
          if (Math.abs(move.x.x - rest.x) < 9 && move.y.x < RAISED + 14 && move.y.x > RAISED - 40 && move.size.x < SMALL + 0.05) {
            sheet.loose = false;
            sheet.inside = now.inside[file] === true;
          }
        } else if (sheet.inside !== (now.inside[file] === true)) {
          move.aim({ x: sheet.inside ? TEAM_X : (DESK_X[file] ?? 0), y: RAISED, turn: 0, size: SMALL });
          if (move.y.x < RAISED + 16) sheet.loose = true;
        } else {
          const fan = fanned === (sheet.inside ? FOLDER : "desk") && (job?.t ?? 9) > file * 0.09;
          const by = sheet.inside ? 0 : file - 1;
          move.aim(fan ? { x: rest.x + by * 10, y: rest.y - (sheet.inside ? 30 : 46), turn: sheet.inside ? rest.turn * 2 : by * 6, size: SMALL } : rest);
        }
        move.step(dt);
        const lit = reading === file && sheet.loose && move.size.x > 0.9;
        written[file] = lit ? Math.min(1, (written[file] ?? 0) + dt / 1.5) : 0;
      });
    };

    /** The pieces of the files on the volume, and the copies that travel. */
    const aimPieces = (now: Desk, dt: number): void => {
      const about = job && job.t >= 0 && job.reply.ok ? job : null;
      const time = about?.t ?? 0;
      const doing = about?.reply.verb;
      const subject = about?.reply.file ?? -1;

      pieces.forEach((one) => {
        const to = chainOf(now, one.file)[one.piece];
        const mine = one.file === subject;
        let seen = to === undefined ? 0 : 1;
        if (mine && doing === "diskput" && time < 0.6) {
          seen = 0;
          if (!about?.before.root.some((entry) => entry.file === one.file)) one.seen = 0;
        } else if (mine && doing === "diskput" && time < 0.78 + one.piece * 0.09) {
          if (one.move.y.to !== apart(one).y) {
            one.move.put(apart(one));
            one.seen = 1;
          }
        } else if (to !== undefined) one.move.aim(well(to));
        else if (mine && doing === "diskdel") {
          const from = chainOf(about?.before ?? now, one.file)[one.piece];
          const gone = time > one.piece * 0.08;
          if (from !== undefined && gone) one.move.aim({ ...well(from), y: wellAt(from).y - 34, turn: one.piece % 2 ? 9 : -9 });
          if (!gone) seen = 1;
        }
        one.seen = ease(one.seen, seen, seen ? 30 : 9, dt);
        one.move.step(dt);
      });

      doubles.forEach((one) => {
        const mine = one.file === subject && doing === "diskget" && time < 0.95;
        const from = chainOf(now, one.file)[one.piece];
        if (!mine || from === undefined) {
          one.seen = 0;
          return;
        }
        if (time < 0.05 + one.piece * 0.05) one.move.put(well(from));
        else {
          one.seen = 1;
          one.move.aim(apart(one));
        }
        one.move.step(dt);
      });

      flying.forEach((one, file) => {
        const rest = restOf(now, file);
        if (file === subject && doing === "diskput" && time < 0.6) {
          if (!one.seen) one.move.put(sheetPose(file));
          one.seen = true;
          one.low = false;
          one.move.aim({ ...BREAK, turn: 0, size: SMALL });
        } else if (file === subject && doing === "diskget" && time >= 0.95 && time < 2.1) {
          if (!one.seen) one.move.put({ ...BREAK, turn: 0, size: SMALL });
          one.seen = true;
          one.low = time > 1.5;
          one.move.aim(one.low ? rest : { ...rest, y: RAISED, turn: 0 });
        } else one.seen = false;
        one.move.step(dt);
      });

      slip.forEach((one, file) => {
        const there = entryOf(now, file) !== undefined && !(file === subject && doing === "diskput" && time < 1);
        one.to = there ? 1 : 0;
        one.step(dt);
      });
    };

    /** The chain is only drawn again when it is another one. */
    let drawn = "";
    const drawChains = (): void => {
      const now = job && job.t < 0 ? job.before : desk;
      const about = job && job.t >= 0 && job.reply.ok && job.reply.verb === "diskput" ? job : null;
      const lines = PAPERS.flatMap((_, file) => {
        const chain = chainOf(now, file);
        const links = file === about?.reply.file ? Math.floor((about.t - 1.2) / 0.1) : chain.length;
        return chain.slice(1, Math.max(1, links + 1)).map((to, i) => {
          const from = chain[i] ?? to;
          const [a, b] = [wellAt(from), wellAt(to)];
          // Side by side: straight across. If not, along the groove between two rows.
          const near = to === from + 1 && a.y === b.y;
          const groove = b.y < a.y ? a.y - 24 : a.y + 24;
          const by = near ? 0 : (file - 1) * 1.5;
          const d = near ? `M${a.x} ${a.y}H${b.x}` : `M${a.x + 14} ${a.y}V${groove + by}H${b.x - 14}V${b.y}`;
          return `<path class="files-link" d="${d}" stroke="#050a16" stroke-width="8.5"/><path class="files-link" d="${d}" stroke="${CHAIN[file]}" stroke-width="5" stroke-dasharray="8 2.6"/>`;
        });
      }).join("");
      if (lines !== drawn) chains.innerHTML = drawn = lines;
    };

    const place = (el: HTMLElement | SVGElement | undefined, at: Pose, z: number): void => {
      if (!el) return;
      const unit = stage.el.clientWidth / WIDTH;
      el.style.transform = `translate(${(at.x * unit).toFixed(2)}px, ${(at.y * unit).toFixed(2)}px) rotate(${at.turn.toFixed(2)}deg) scale(${at.size.toFixed(4)})`;
      const layerOf = String(z);
      if (el.style.zIndex !== layerOf) el.style.zIndex = layerOf;
    };
    const poseOf = (move: Mover): Pose => ({ x: move.x.x, y: move.y.x, turn: move.turn.x, size: move.size.x });

    return {
      lead: 1.4,
      step(dt) {
        if (hand) quiet = QUIET;
        else quiet -= dt;
        // Once the visitor has stopped, the first command does not keep anybody waiting.
        if (quiet > 0) wait = 0.3;
        if (job) {
          const typing = job.t < 0;
          job.t += dt;
          if (typing && job.t >= 0) {
            const { reply, line } = job;
            if (reply.verb === "cat") reading = reply.file;
            if (reply.verb === "dir" && reply.ok) fanned = line === "dir" ? "desk" : FOLDER;
            jolt = reply.ok ? 0 : 1;
            shaken = reply.ok || reply.verb === "mv" ? null : reply.verb.startsWith("disk") ? "tray" : "team";
          }
          // Whatever a visitor started plays to its end, also while the rest is paused.
          if (job.visitor && job.t < 2.6 && !stage.calm) stage.touched();
        }
        jolt = ease(jolt, 0, 4, dt);

        if (stage.auto && !hand && quiet <= 0 && (wait -= dt) <= 0) {
          start(idleLine(desk, last), false);
          wait = between(4.6, 7.5) + (last === "cat" ? 1.5 : 0);
        }

        const now = job && job.t < 0 ? job.before : desk;
        folder.to = now.folder ? 1 : 0;
        folder.step(dt);
        aimSheets(now, dt);
        aimPieces(now, dt);
      },
      draw() {
        const t = stage.calm ? 0 : stage.t;
        const now = job && job.t < 0 ? job.before : desk;

        if (hand?.pulled) {
          const to = drop(hand.file, hand.at);
          show(to?.line ?? "", 99, null);
          goals.forEach((goal, i) => goal.classList.toggle("is-on", to?.goal === i));
        } else {
          for (const goal of goals) goal.classList.remove("is-on");
          if (job) show(job.line, Math.round(job.line.length * clamp(1 + job.t / job.typing, 0, 1)), job.t > 0.12 ? job.reply.out : null);
        }
        caret.classList.toggle("is-off", !stage.calm && stage.auto && t % 1.1 > 0.6);

        sheets.forEach((sheet, file) => {
          const pose = poseOf(sheet.move);
          const still = sheet.loose ? 0.4 : 1;
          const stir = stage.calm || hand?.file === file ? 0 : still;
          const live = {
            ...pose,
            x: pose.x + Math.sin(t * 0.7 + file * 2.1) * 1.4 * stir,
            y: pose.y + Math.sin(t * 1.15 + file * 1.7) * 3.4 * stir,
            turn: pose.turn + Math.sin(t * 0.85 + file * 2.6) * 0.9 * stir,
          };
          const z = hand?.file === file ? 12 : sheet.loose ? 9 : 2 + file;
          const one = papers[file];
          place(one, live, z);
          // Its button lies above everything it can be seen above, but under the folders' fronts.
          place(grips[file], live, sheet.loose ? 20 + z : 14 + file);
          const lift = clamp((pose.size - SMALL) / (1 - SMALL), 0, 1);
          shades[file]?.setAttribute("transform", `translate(${(lift * 8 + (sheet.loose ? 6 : 0)).toFixed(1)} ${(lift * 11 + (sheet.loose ? 8 : 0)).toFixed(1)})`);
          const done = written[file] ?? 0;
          if (bars[file]) bars[file].style.opacity = String(clamp(1 - lift * 1.6, 0, 1));
          const all = PAPERS[file]?.lines ?? [];
          const letters = Math.round(done * all.join("").length);
          let before = 0;
          words[file]?.forEach((word, line) => {
            const text = (all[line] ?? "").slice(0, Math.max(0, letters - before));
            before += all[line]?.length ?? 0;
            if (word.textContent !== text) word.textContent = text;
          });
        });
        flying.forEach((one, file) => {
          const el = copies[file];
          if (el) el.style.visibility = one.seen ? "" : "hidden";
          if (one.seen) place(el, poseOf(one.move), one.low ? 2 + file : 11);
        });

        clips.forEach((clip, i) => clip?.classList.toggle("is-off", i % PAPERS.length !== chosen));

        const nod = Math.sin(jolt * 26) * jolt * 7;
        const up = 1 - folder.x;
        for (const one of team) {
          one.style.transform = `translate(${shaken === "team" ? nod.toFixed(2) : 0}px, ${(-up * 62).toFixed(2)}%)`;
          one.style.opacity = clamp(folder.x * 2.2, 0, 1).toFixed(2);
        }
        tray.style.transform = shaken === "tray" ? `translateX(${nod.toFixed(2)}px)` : "";

        // A small wave goes along each chain, in the order it is read.
        const wave = (t * 5) % 26;
        pieces.forEach((one, i) => {
          const el = chips[i];
          if (!el) return;
          const flight = Math.abs(one.move.y.to - one.move.y.x) > 3 || Math.abs(one.move.x.to - one.move.x.x) > 3;
          const pose = poseOf(one.move);
          const crest = stage.calm || flight ? 0 : Math.max(0, 1 - Math.abs(wave - one.piece - one.file * 7)) * 3.5;
          el.style.opacity = one.seen.toFixed(2);
          place(el, { ...pose, y: pose.y - crest, size: 1 }, flight || one.seen < 0.95 || pose.y < 395 ? 10 : 3);
        });
        doubles.forEach((one, i) => {
          const el = twins[i];
          if (el) el.style.visibility = one.seen ? "" : "hidden";
          if (one.seen) place(el, { ...poseOf(one.move), size: 1 }, 10);
        });
        slip.forEach((one, file) => {
          const el = slips[file];
          const name = entryOf(now, file)?.name;
          const text = stored[file];
          if (text && name !== undefined && text.textContent !== name) text.textContent = name;
          el?.setAttribute("transform", `translate(0 ${((1 - one.x) * 14).toFixed(2)})`);
          if (el) el.style.opacity = clamp(one.x, 0, 1).toFixed(2);
        });
        drawChains();
      },
    };
  },
};
