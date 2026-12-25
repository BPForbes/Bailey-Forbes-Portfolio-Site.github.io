/**
 * Homework Central as a thing on a desk: a composition book left open in a
 * breeze. A gust gets below the top page and carries it over, and the next page
 * is then the one in the wind. A visitor can pull a page over, sweep across the
 * pages, and flick the pencil.
 *
 * What is written is working, not words: a triangle, a wave, a network.
 */
import { blow, ground, lay, lift, onRight, PIECES, PILE, settle, WIDTH, type Leaf, type Spot } from "./paper.js";
import { between, clamp, ease, TAU, type ObjectKind, type Point } from "./stage.js";

const HEIGHT = 318;
const PIECE = WIDTH / PIECES;
const LEAVES = 9;
const CORNER = 16;
/** Where the middle of the book is, and how far away the eye. */
const CX = 320;
const CY = 226;
const FAR = 1150;
/** The book leans away from us. */
const COS = Math.cos(0.56);
const SIN = Math.sin(0.56);
/** The part of the drawing the canvas covers. */
const BOX = [-20, -106, 680, 560] as const;

type Pair = readonly [number, number];
type Line = readonly Pair[];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** A slow drift between about -1 and 1 that never repeats. */
const wander = (t: number): number => (Math.sin(t + 12.9) + 0.6 * Math.sin(t * 2.17 + 4.1) + 0.9 * Math.sin(t * 0.43 + 7.7)) / 2.5;
const project = (x: number, y: number, z: number): Pair => {
  const near = FAR / (FAR - (y * SIN + z * COS));
  return [CX + x * near, CY + (y * COS - z * SIN) * near];
};

/* What is written on the pages. */
const RULE = 17.5;
const TOP = 44;
type Random = () => number;
const randomFrom = (seed: number): Random => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const curve = (point: (t: number) => Pair, from: number, to: number, parts = 40): Pair[] =>
  Array.from({ length: parts + 1 }, (_, i) => point(lerp(from, to, i / parts)));
const ring = (x: number, y: number, r: number): Pair[] => curve((t) => [x + r * Math.cos(t), y + r * Math.sin(t)], 0, TAU, 14);

function writing(random: Random, from: number, rows: number, last = 0.7): Line[] {
  const lines: Line[] = [];
  for (let row = 0; row < rows; row++) {
    const y = TOP + (from + row) * RULE - 3;
    const stop = row === rows - 1 ? 46 + 170 * last : 214 + random() * 16;
    for (let x = 46; x < stop; ) {
      const long = 10 + random() * 26;
      const tall = random() * 6;
      const word: Pair[] = [];
      for (let i = 0; i <= long; i += 1) {
        const stem = Math.max(0, Math.sin(i * 0.37 + tall) - 0.72) * 15;
        word.push([x + i + Math.sin(i * 1.35) * 1.5, y - 2.4 - Math.sin(i * 1.35 + 1.1) * 2.1 - stem]);
      }
      lines.push(word);
      x += long + 6;
    }
  }
  return lines;
}

const DRAWINGS: ReadonlyArray<(random: Random) => Line[]> = [
  // A right triangle.
  (random) => [
    ...writing(random, 0, 3),
    [[62, 236], [196, 236], [62, 136], [62, 236]],
    [[74, 236], [74, 224], [62, 224]],
    curve((t) => [196 - 30 * Math.cos(t), 236 - 30 * Math.sin(t)], 0, 0.64, 8),
    [[62, 236], [110.3, 171.8]],
    ...writing(random, 13, 2, 0.4),
  ],
  // A wave on its axes.
  (random) => [
    ...writing(random, 0, 2),
    [[52, 176], [222, 176]],
    [[64, 108], [64, 246]],
    [[218, 172], [222, 176], [218, 180]],
    [[60, 112], [64, 108], [68, 112]],
    curve((x) => [x, 176 - 48 * Math.sin((x - 64) / 24)], 64, 216, 54),
    [[74, 112], [128, 146]],
    ...writing(random, 13, 2, 0.6),
  ],
  // A network in four layers.
  (random) => {
    const layers = [3, 5, 5, 2].map((many, i) =>
      Array.from({ length: many }, (_, k): Pair => [70 + i * 48, 172 + (k - (many - 1) / 2) * 27]),
    );
    const links = layers.flatMap((layer, i) =>
      layer.flatMap((a) => (layers[i + 1] ?? []).map((b): Line => [[a[0] + 6, a[1]], [b[0] - 6, b[1]]])),
    );
    return [
      ...writing(random, 0, 2),
      ...links,
      ...layers.flat().map(([x, y]) => ring(x, y, 6)),
      ...writing(random, 13, 2, 0.8),
    ];
  },
  // A triangle in a circle.
  (random) => [
    ...writing(random, 0, 4, 0.5),
    ring(136, 190, 52),
    ring(136, 190, 2),
    [[136, 190], [181, 164]],
    [[91, 216], [136, 138], [181, 216], [91, 216]],
    ...writing(random, 13, 2, 0.3),
  ],
  // Measurements, and the line through them.
  (random) => [
    ...writing(random, 0, 2),
    [[58, 250], [58, 120]],
    [[58, 250], [220, 250]],
    [[64, 238], [214, 138]],
    ...Array.from({ length: 12 }, (_, i): Line => {
      const [x, y] = [72 + i * 12, 236 - i * 8.2 + (random() - 0.5) * 34];
      return [[x - 3, y - 3], [x + 3, y + 3], [x, y], [x - 3, y + 3], [x + 3, y - 3]];
    }),
    ...writing(random, 13, 1, 0.9),
  ],
  (random) => writing(random, 0, 12, 0.5),
  // A box.
  (random) => [
    ...writing(random, 0, 3, 0.8),
    [[88, 238], [88, 158], [168, 158], [168, 238], [88, 238]],
    [[88, 158], [118, 130], [198, 130], [168, 158]],
    [[198, 130], [198, 210], [168, 238]],
    ...writing(random, 13, 2, 0.6),
  ],
];

/** What is written on one side of a sheet, sorted by the piece of paper it is on. */
function byPiece(lines: readonly Line[], place: (x: number) => number): Line[][] {
  const pieces: Pair[][][] = Array.from({ length: PIECES }, () => []);
  for (const line of lines) {
    line.slice(1).forEach((end, i) => {
      const start = line[i];
      if (!start) return;
      const [from, to] = [place(start[0]), place(end[0])];
      // Where the stroke goes from one piece to the next, it is cut in two.
      const cuts = [0, 1];
      for (let j = 1; j < PIECES; j++) {
        const at = (j * PIECE - from) / (to - from);
        if (at > 0 && at < 1) cuts.push(at);
      }
      cuts.sort((a, b) => a - b);
      cuts.slice(1).forEach((cut, k) => {
        const [first, second] = [cuts[k] ?? 0, cut];
        const spot = (t: number): Pair => [lerp(from, to, t), lerp(start[1], end[1], t)];
        const on = pieces[clamp(Math.floor(spot((first + second) / 2)[0] / PIECE), 0, PIECES - 1)];
        const last = on?.[on.length - 1];
        const tip = last?.[last.length - 1];
        const [a, b] = [spot(first), spot(second)];
        if (last && tip && Math.hypot(tip[0] - a[0], tip[1] - a[1]) < 1e-6) last.push(b);
        else on?.push([a, b]);
      });
    });
  }
  return pieces;
}

const MARKUP = `
<canvas class="book" data-cover aria-hidden="true"></canvas>
<canvas class="book" data-book aria-hidden="true"></canvas>
<button type="button" class="object-knob book-pages" data-pages><span class="visually-hidden">Turn a page. The left and right arrows choose which way.</span></button>
<svg class="object-part book-pencil" data-pencil viewBox="-150 -14 300 28" aria-hidden="true" focusable="false">
  <path d="M-142 9H86L124 2" fill="none" stroke="#060c1a" stroke-opacity=".26" stroke-width="9" stroke-linecap="round" transform="translate(5 7)"/>
  <rect x="-150" y="-9" width="17" height="18" rx="5" fill="#e88b8f"/><rect x="-149" y="-8" width="15" height="5" rx="2.5" fill="#f8b9ba"/>
  <rect x="-134" y="-10" width="26" height="20" fill="#aab5c6"/><rect x="-134" y="-8" width="26" height="5" fill="#f3f6fa"/><path d="M-134 6H-108V10H-134Z" fill="#6f7c93"/><path d="M-129-10V10M-125-10V10M-117-10V10M-113-10V10" stroke="#39465e" stroke-opacity=".7" stroke-width="1.3"/>
  <path d="M-108-10H92V-3.5H-108Z" fill="#4f79cf"/><path d="M-108-3.5H92V3.5H-108Z" fill="#1f468f"/><path d="M-108 3.5H92V10H-108Z" fill="#0d2657"/>
  <path d="M92-10 98-7 93-3.5 98 0 93 3.5 98 7 92 10 138 2Q142 0 138-2Z" fill="#e6d9c8"/><path d="M93 3.5 98 7 92 10 138 2 140 .5Z" fill="#b9a893"/><path d="M127-4 138-2Q142 0 138 2L127 4Q124 0 127-4Z" fill="#1b2741"/>
  <path class="disk-grip" data-pencil-grip d="M-156-22H146V22H-156Z" fill="transparent"/>
</svg>
<button type="button" class="object-knob book-flick" data-pencil-key><span class="visually-hidden">Flick the pencil. The arrow keys push it.</span></button>`;

/** The colour of paper in the light and turned away from it. */
const PAPER = [253, 254, 255] as const;
const SHADE = [139, 157, 193] as const;
const paper = (lit: number): string => `rgb(${PAPER.map((full, i) => Math.round(lerp(SHADE[i] ?? 0, full, lit))).join(" ")})`;
const INK = "rgb(11 31 69";

type Pen = CanvasRenderingContext2D;
const trace = (pen: Pen, points: Line): void => {
  points.forEach(([x, y], i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
};
const shape = (pen: Pen, points: Line, fill: string | CanvasPattern | CanvasGradient): void => {
  pen.beginPath();
  trace(pen, points);
  pen.closePath();
  pen.fillStyle = fill;
  pen.fill();
};

/** The marbled board of a composition book, as a tile. */
function marble(): HTMLCanvasElement {
  const size = 192;
  const tile = document.createElement("canvas");
  tile.width = tile.height = size;
  const pen = tile.getContext("2d");
  if (!pen) return tile;
  const random = randomFrom(7);
  const lattice = Array.from({ length: 1024 }, () => random());
  const smooth = (a: number): number => a * a * (3 - 2 * a);
  const noise = (x: number, y: number, around: number): number => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const spot = (a: number, b: number): number => lattice[((b % around) * 32 + (a % around)) % 1024] ?? 0;
    const row = (b: number): number => lerp(spot(i, b), spot(i + 1, b), smooth(x - i));
    return lerp(row(j), row(j + 1), smooth(y - j));
  };
  const image = pen.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const vein = Math.abs(noise(x / 12, y / 12, 16) - 0.5) + 0.6 * Math.abs(noise(x / 6, y / 6, 32) - 0.5);
      image.data.set(vein < 0.13 ? [233, 240, 251, 255] : [17, 36, 78, 255], (y * size + x) * 4);
    }
  }
  pen.putImageData(image, 0, 0);
  return tile;
}

/** The covers and the pages below never move, so they are drawn once, on a canvas of their own. */
function drawStill(pen: Pen): void {
  const scale = pen.getTransform();
  const board = (x: number, z: number): Pair[] => {
    const y = HEIGHT / 2 + 9;
    return [project(-x, -y, z), project(x, -y, z), project(x, y, z), project(-x, y, z)];
  };
  const half = WIDTH + 11;
  pen.save();
  pen.shadowColor = "rgb(6 18 44 / 0.5)";
  pen.shadowBlur = 24 * scale.a;
  pen.shadowOffsetX = 8 * scale.a;
  pen.shadowOffsetY = 14 * scale.a;
  shape(pen, board(half, 0), "#0b1a38");
  pen.restore();
  const pattern = pen.createPattern(marble(), "repeat");
  pattern?.setTransform(new DOMMatrix().scale(0.5, 0.42));
  shape(pen, board(half, 3), pattern ?? "#11244e");
  pen.strokeStyle = "rgb(6 18 44 / 0.7)";
  pen.lineWidth = 1.2;
  pen.stroke();
  shape(pen, board(15, 3), "#081630");

  for (const side of [-1, 1]) {
    const across = Array.from({ length: 25 }, (_, i) => (side * WIDTH * i) / 24);
    const back = across.slice().reverse();
    const row = (y: number, part: number): Pair[] => across.map((x) => project(x, y, ground(x) * part));
    for (const [y, fill] of [[-HEIGHT / 2, "#dfe6f1"], [HEIGHT / 2, "#e8edf6"]] as const) {
      shape(pen, [...row(y, 1), ...back.map((x) => project(x, y, 0))], fill);
    }
    shape(pen, [...row(-HEIGHT / 2, 1), ...back.map((x) => project(x, HEIGHT / 2, ground(x)))], "#f4f7fc");
    pen.strokeStyle = "rgb(84 106 150 / 0.5)";
    pen.lineWidth = 0.6;
    for (const part of [0.2, 0.4, 0.6, 0.8]) {
      pen.beginPath();
      trace(pen, row(HEIGHT / 2, part));
      pen.stroke();
    }
  }
}

export const notebook: ObjectKind = {
  width: 640,
  height: 440,
  label: "An open notebook whose pages turn in a breeze, and a pencil.",
  markup: MARKUP,
  run(stage) {
    const pen = stage.canvas(stage.find<HTMLCanvasElement>("[data-book]"), BOX);
    const below = stage.canvas(stage.find<HTMLCanvasElement>("[data-cover]"), BOX);
    const MARGIN: Line = [[36, 0], [36, HEIGHT]];
    /** The two sides of each sheet. The back reads from its other edge. */
    const sheets = DRAWINGS.map((_, i) => {
      const side = (k: number, place: (x: number) => number): { margin: Line[][]; marks: Line[][] } => ({
        margin: byPiece([MARGIN], place),
        marks: byPiece(DRAWINGS[(i * 2 + k) % DRAWINGS.length]?.(randomFrom((i * 2 + k) * 97 + 11)) ?? [], place),
      });
      return { front: side(0, (x) => x), back: side(1, (x) => WIDTH - x) };
    });
    let made = 0;
    /** The far corner of a sheet follows late, so a sheet twists. */
    const late = new WeakMap<Leaf, Spot[]>();
    const fresh = (side: -1 | 1): Leaf => {
      const leaf = lay(made++, side);
      late.set(leaf, leaf.spots.map(({ x, z }) => ({ x, z })));
      return leaf;
    };
    /** Every loose leaf, the first page first. */
    const book = Array.from({ length: LEAVES }, (_, i) => fresh(i < 4 ? -1 : 1));

    let gust = 0;
    let gustTo = 0;
    let wait = 0.2;
    /** What a visitor blows, and for how much longer. */
    let puff = 0;
    let puffFor = 0;
    /** The air a passing pointer drags along. */
    let sweep = 0;
    let hand: { leaf: Leaf; j: number; x: number; z: number; from: Point; moved: boolean } | null = null;

    let before: { x: number; time: number } | null = null;
    stage.el.addEventListener("pointermove", (event) => {
      const { x } = stage.at(event);
      const passed = before ? (event.timeStamp - before.time) / 1000 : 0;
      if (before && passed > 0 && passed < 0.12) sweep = lerp(sweep, clamp((x - before.x) / passed, -2500, 2500), 0.3);
      before = { x, time: event.timeStamp };
    });

    const pencil = { x: 0, y: 0, a: -0.04, vx: 0, vy: 0, va: 0 };
    let grasp: { dx: number; dy: number; x: number; y: number; arm: number; vy: number; time: number } | null = null;
    const pencilEl = stage.find<SVGElement>("[data-pencil]");

    /** Where on the lying page a pointer is, from the spine. */
    const onPage = ({ x, y }: Point): number => {
      const dy = y - CY;
      return ((x - CX) * (FAR - ((dy * FAR) / (COS * FAR + dy * SIN)) * SIN)) / FAR;
    };
    const follow = (at: Point): void => {
      if (!hand) return;
      const reach = hand.j * PIECE * 0.975;
      hand.x = clamp(onPage(at), -reach, reach);
      hand.z = Math.max(ground(hand.x) + 8, Math.sqrt(Math.max(0, reach * reach - hand.x * hand.x)) * 0.97);
    };
    const turn = (way: number): void => {
      puff = way * 1500;
      puffFor = 0.55;
      stage.touched();
    };
    stage.hold({
      grip: stage.find("[data-pages]"),
      button: stage.find<HTMLButtonElement>("[data-pages]"),
      down(at) {
        const x = onPage(at);
        const side = book.filter((leaf) => onRight(leaf) === x > 0);
        const leaf = x > 0 ? side[0] : side[side.length - 1];
        if (!leaf) return;
        hand = { leaf, j: clamp(Math.round(Math.abs(x) / PIECE), 5, PIECES), x, z: 0, from: at, moved: false };
        follow(at);
      },
      move(at) {
        if (hand && Math.hypot(at.x - hand.from.x, at.y - hand.from.y) > 8) hand.moved = true;
        follow(at);
      },
      up(lost) {
        // A press with no pull turns the page that was pressed.
        const pressed = hand && !hand.moved && !lost ? hand.from : null;
        hand = null;
        if (pressed) turn(onPage(pressed) > 0 ? -1 : 1);
      },
      press: () => turn(-1),
      nudge(x) {
        if (x !== 0) turn(x < 0 ? 1 : -1);
      },
    });
    stage.hold({
      grip: stage.find("[data-pencil-grip]"),
      button: stage.find<HTMLButtonElement>("[data-pencil-key]"),
      down(at) {
        grasp = { dx: at.x - pencil.x, dy: at.y - pencil.y, x: pencil.x, y: pencil.y, arm: at.x - CX - pencil.x, vy: 0, time: stage.t };
      },
      move(at) {
        if (!grasp) return;
        const y = at.y - grasp.dy;
        const passed = Math.max(0.008, stage.t - grasp.time);
        grasp.vy = lerp(grasp.vy, (y - grasp.y) / passed, 0.4);
        grasp.time = stage.t;
        grasp.x = at.x - grasp.dx;
        grasp.y = y;
      },
      up() {
        // Let go of an end while it moves, and it spins.
        if (grasp) pencil.va += clamp((grasp.arm * grasp.vy) / 9000, -14, 14);
        grasp = null;
      },
      press() {
        pencil.va += 9;
        pencil.vx += 120;
      },
      nudge(x, y) {
        pencil.vx += x * 260;
        pencil.vy += y * 180;
        pencil.va += x * 1.5;
      },
    });

    const stepPencil = (dt: number, wind: number): void => {
      const [pull, drag] = grasp ? [420, 38] : [16, 2.6];
      const free = grasp ? 0 : wind;
      pencil.vx += (((grasp?.x ?? 0) - pencil.x) * pull - pencil.vx * drag + free * 0.05) * dt;
      pencil.vy += (((grasp?.y ?? 0) - pencil.y) * pull - pencil.vy * drag) * dt;
      pencil.va += (Math.sin(-0.04 - pencil.a) * 9 - pencil.va * 1.5 + free * 0.0006) * dt;
      pencil.x += pencil.vx * dt;
      pencil.y += pencil.vy * dt;
      pencil.a += pencil.va * dt;
    };

    /* Drawing. */
    /** A spot on a leaf: `across` from the spine, `down` from the top. */
    const spotOn = (leaf: Leaf, across: number, down: number): Pair => {
      const along = clamp(across / PIECE, 0, PIECES);
      const j = Math.min(PIECES - 1, Math.floor(along));
      const [top, foot] = [late.get(leaf), leaf.spots];
      const [a, b, c, d] = [top?.[j], top?.[j + 1], foot[j], foot[j + 1]];
      if (!a || !b || !c || !d) return [CX, CY];
      const [t, v] = [along - j, down / HEIGHT];
      return project(
        lerp(lerp(a.x, c.x, v), lerp(b.x, d.x, v), t),
        down - HEIGHT / 2,
        lerp(lerp(a.z, c.z, v), lerp(b.z, d.z, v), t),
      );
    };
    const across = Array.from({ length: PIECES + 1 }, (_, j) => j * PIECE);
    const inner = across.slice(0, PIECES);
    const corner = curve((t) => [WIDTH - CORNER + CORNER * Math.sin(t), CORNER - CORNER * Math.cos(t)], 0, Math.PI / 2, 5);
    /** The loose edge, from top to bottom. */
    const rounded = (leaf: Leaf): Pair[] => [
      ...corner.map(([s, y]) => spotOn(leaf, s, y)),
      ...corner.slice().reverse().map(([s, y]) => spotOn(leaf, s, HEIGHT - y)),
    ];
    const outline = (leaf: Leaf): void => {
      pen.beginPath();
      trace(pen, [
        ...inner.map((s) => spotOn(leaf, s, 0)),
        ...rounded(leaf),
        ...inner.slice().reverse().map((s) => spotOn(leaf, s, HEIGHT)),
      ]);
      pen.closePath();
    };
    /** How much light a piece of a leaf catches, from the upper left. */
    const pieceLit = (leaf: Leaf, j: number): number => {
      const [a, b] = [leaf.spots[j], leaf.spots[j + 1]];
      if (!a || !b) return 1;
      const long = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const lit = (((b.z - a.z) * 0.5 + (b.x - a.x) * 0.86) / long) * (b.x >= a.x ? 1 : -1);
      return clamp((lit - 0.02) / 0.82, 0, 1) ** 0.7 * (1 - 0.3 * Math.exp((-(j + 0.4) * PIECE) / 24));
    };
    const litAt = (leaf: Leaf, j: number): number =>
      (pieceLit(leaf, Math.max(0, j - 1)) + pieceLit(leaf, Math.min(PIECES - 1, j))) / 2;

    const draw = (colour: string, width: number, lines: readonly Line[]): void => {
      pen.beginPath();
      for (const line of lines) trace(pen, line);
      pen.strokeStyle = colour;
      pen.lineWidth = width;
      pen.stroke();
    };
    const drawLeaf = (leaf: Leaf, buried: boolean): void => {
      const sheet = sheets[leaf.id % sheets.length];
      pen.lineJoin = pen.lineCap = "round";
      for (let j = 0; j < PIECES; j++) {
        // Each piece goes a little under the next, so no gap shows. The last has the round corners.
        const last = j === PIECES - 1;
        const [s, e] = [j * PIECE, (j + 1) * PIECE];
        const under = e + (last ? 0 : 1);
        const [a, b, c, d] = [spotOn(leaf, s, 0), spotOn(leaf, under, 0), spotOn(leaf, under, HEIGHT), spotOn(leaf, s, HEIGHT)];
        const [from, to] = [(a[0] + d[0]) / 2, (b[0] + c[0]) / 2];
        const [first, second] = [paper(litAt(leaf, j)), paper(litAt(leaf, j + 1))];
        let tone: string | CanvasGradient = first;
        if (first !== second && Math.abs(to - from) > 1) {
          tone = pen.createLinearGradient(from, 0, to, 0);
          tone.addColorStop(0, first);
          tone.addColorStop(1, second);
        }
        shape(pen, last ? [a, ...rounded(leaf), d] : [a, b, c, d], tone);
        if (buried || !sheet) continue;
        const rows: Line[] = [];
        for (let y = TOP; y < HEIGHT - 8; y += RULE) rows.push([spotOn(leaf, s, y), spotOn(leaf, e, y)]);
        draw("rgb(96 141 214 / 0.5)", 0.85, rows);
        // Where the paper curls over, one piece shows its front and the next its back.
        const turned = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
        const side = turned > 0 ? sheet.front : sheet.back;
        const on = (lines: readonly Line[] | undefined): Line[] =>
          (lines ?? []).map((line) => line.map(([x, y]) => spotOn(leaf, x, y)));
        const margin = on(side.margin[j]);
        if (margin.length > 0) draw("rgb(217 92 112 / 0.6)", 1, margin);
        draw("rgb(38 51 82 / 0.82)", 1.15, on(side.marks[j]));
      }
      outline(leaf);
      pen.strokeStyle = "rgb(52 74 118 / 0.34)";
      pen.lineWidth = 0.8;
      pen.stroke();
    };
    /** What a lifted leaf throws on the pages below. */
    const drawShadow = (leaf: Leaf): void => {
      const high = Math.max(...leaf.spots.map((spot) => spot.z));
      if (high < PILE + 5) return;
      const cast = leaf.spots.map((spot) => clamp(spot.x + spot.z * 0.42, -WIDTH, WIDTH));
      const [from, to] = [Math.min(0, ...cast), Math.max(0, ...cast)];
      const dark = 0.3 * (1 - clamp(high / (WIDTH * 1.25), 0, 0.8));
      const fade = pen.createLinearGradient(CX + from * 1.05, 0, CX + to * 1.05, 0);
      fade.addColorStop(0, `${INK} / ${from < -6 ? 0 : dark})`);
      fade.addColorStop(clamp(-from / (to - from || 1), 0, 1), `${INK} / ${dark})`);
      fade.addColorStop(1, `${INK} / ${to > 6 ? 0 : dark})`);
      const y = HEIGHT / 2;
      shape(pen, [project(from, -y, PILE), project(to, -y, PILE), project(to, y, PILE), project(from, y, PILE)], fade);
    };
    /** Lying flat, so nothing below it shows. */
    const covers = (leaf: Leaf | undefined): boolean =>
      leaf !== undefined && Math.abs(leaf.spots[PIECES]?.x ?? 0) > WIDTH * 0.97 && leaf.spots.every((spot) => spot.z < PILE + 7);
    let still = false;

    return {
      lead: 3,
      step(dt) {
        if (!stage.auto) gustTo = 0;
        else if ((wait -= dt) <= 0) {
          gustTo = gustTo === 0 ? (Math.random() < 0.2 ? 1 : -1) * between(850, 1900) : 0;
          wait = gustTo === 0 ? between(0.25, 0.9) : between(0.35, 0.9);
        }
        if ((puffFor -= dt) < 0) puff = 0;
        gust = ease(gust, gustTo, 6, dt);
        sweep = ease(sweep, 0, 7, dt);
        const wind = clamp(gust + puff + (stage.calm ? 0 : sweep * 0.9), -2200, 2200);
        blow(book, wind, stage.auto ? 150 * wander(stage.t * 9) : 0, dt);
        const held = hand?.leaf.spots[hand.j];
        if (hand && held) {
          held.x = lerp(held.x, hand.x, 0.3);
          held.z = lerp(held.z, hand.z, 0.3);
        }
        settle(book);
        for (const leaf of book) {
          late.get(leaf)?.forEach((spot, j) => {
            const to = leaf.spots[j];
            if (!to) return;
            spot.x = ease(spot.x, to.x, 24, dt);
            spot.z = ease(spot.z, to.z, 24, dt);
          });
        }
        // The book never runs out: a leaf buried on one side comes back at the bottom of the other.
        const right = book.filter(onRight).length;
        const angle = (i: number): number => {
          const leaf = book[i];
          return leaf ? lift(leaf) : 0;
        };
        if (!hand && right < 4 && angle(0) > 3 && angle(2) > 2.95) {
          book.shift();
          book.push(fresh(1));
        } else if (!hand && right > LEAVES - 4 && angle(LEAVES - 1) < 0.14 && angle(LEAVES - 3) < 0.19) {
          book.pop();
          book.unshift(fresh(-1));
        }
        stepPencil(dt, wind);
      },
      draw() {
        if (!still) drawStill(below);
        still = true;
        pen.clearRect(...BOX);
        // The lowest first on each side.
        for (const side of [book.filter((leaf) => !onRight(leaf)), book.filter(onRight).reverse()]) {
          side.forEach((leaf, i) => {
            drawShadow(leaf);
            drawLeaf(leaf, covers(side[i + 1]));
          });
        }
        const unit = stage.el.clientWidth / 640;
        pencilEl.style.transform = `translate(${(pencil.x * unit).toFixed(2)}px, ${(pencil.y * unit).toFixed(2)}px) rotate(${pencil.a.toFixed(4)}rad)`;
      },
      resized() {
        still = false;
      },
    };
  },
};
