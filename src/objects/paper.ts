/**
 * A sheet of paper bound along one edge, as seen from its end: a strip of short
 * pieces that has weight, stiffness, and air under it. No drawing here, so it can
 * be tested as it is.
 */
/** The width of a page, and in how many pieces it bends. */
export const WIDTH = 248;
export const PIECES = 10;
const PIECE = WIDTH / PIECES;
/** How high the pages below are piled. */
export const PILE = 11;

export interface Spot {
  x: number;
  z: number;
}
/** A spot keeps where it was one step ago: that is its speed. */
export interface Moving extends Spot {
  wasX: number;
  wasZ: number;
}

export interface Leaf {
  /** Which sheet it is, for what is written on it. */
  readonly id: number;
  /** From the spine outwards. */
  readonly spots: Moving[];
}

/** The pages below dip into the spine. */
export const ground = (x: number): number => PILE * (1 - Math.exp(-Math.abs(x) / 20));

export function lay(id: number, side: -1 | 1): Leaf {
  const spots = Array.from({ length: PIECES + 1 }, (_, j) => {
    const x = side * j * PIECE * 0.995;
    const z = ground(x) + 1;
    return { x, z, wasX: x, wasZ: z };
  });
  return { id, spots };
}

const edgeOf = (leaf: Leaf): Spot => leaf.spots[PIECES] ?? { x: 0, z: 0 };
export const onRight = (leaf: Leaf): boolean => edgeOf(leaf).x > 0;
/** The angle a leaf stands at: 0 flat on the right, half a turn flat on the left. */
export const lift = (leaf: Leaf): number => Math.atan2(edgeOf(leaf).z, edgeOf(leaf).x);

const within = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Air pushes a leaf across its face, and gets in below its loose edge. */
export function blow(book: readonly Leaf[], wind: number, flutter: number, dt: number): void {
  book.forEach((leaf, i) => {
    const right = onRight(leaf);
    const above = book[right ? i - 1 : i + 1];
    // Only a leaf with nothing lying on it is out in the wind.
    const open = !above || onRight(above) !== right ? 1 : within(Math.abs(lift(above) - lift(leaf)) / 0.22, 0, 1);
    const under = open * Math.max(0, right ? -wind : wind) * 2.9;
    for (let j = PIECES; j > 0; j--) {
      const [a, b] = [leaf.spots[j - 1], leaf.spots[j]];
      if (!a || !b) continue;
      const long = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [faceX, faceZ] = [-(b.z - a.z) / long, (b.x - a.x) / long];
      let vx = (b.x - b.wasX) / dt;
      let vz = (b.z - b.wasZ) / dt;
      const push = ((wind * open - vx) * faceX + (flutter * open - vz) * faceZ) * 3.3;
      const low = 1 - within((b.z - PILE) / 90, 0, 1);
      vx += push * faceX * dt - vx * 0.5 * dt;
      vz += (push * faceZ - 1500 + under * low * (j / PIECES) ** 1.6) * dt;
      b.wasX = b.x;
      b.wasZ = b.z;
      b.x += vx * dt;
      b.z += vz * dt;
    }
  });
}

/** Paper does not stretch, and it does not like to bend. */
function keepShape(spots: readonly Moving[]): void {
  /** Hold two spots of the strip at least `least` apart. */
  const stiffen = (j: number, back: number, least: number, much: number): void => {
    const [a, b] = [spots[j - back], spots[j]];
    if (!a || !b) return;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const apart = Math.hypot(dx, dz) || 1;
    if (apart >= least) return;
    const by = ((apart - least) / apart) * much;
    b.x -= dx * by;
    b.z -= dz * by;
    if (j > back) {
      a.x += dx * by;
      a.z += dz * by;
    }
  };
  for (let j = 1; j <= PIECES; j++) {
    const [a, b] = [spots[j - 1], spots[j]];
    if (!a || !b) continue;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const apart = Math.hypot(dx, dz) || 1;
    // The first spot is sewn into the spine.
    const by = ((apart - PIECE) / apart) * (j === 1 ? 1 : 0.5);
    b.x -= dx * by;
    b.z -= dz * by;
    if (j > 1) {
      a.x += dx * by;
      a.z += dz * by;
    }
    if (j > 1) stiffen(j, 2, PIECE * 1.985, 0.45);
    if (j > 3) stiffen(j, 4, PIECE * 3.84, 0.3);
  }
}

/** Keeps every sheet its length, none through the next, and all on the pile. */
export function settle(book: readonly Leaf[]): void {
  for (let round = 0; round < 9; round++) {
    for (const leaf of book) keepShape(leaf.spots);
    for (let i = 0; i < book.length - 1; i++) {
      for (let j = 1; j <= PIECES; j++) {
        const [a, b] = [book[i]?.spots[j], book[i + 1]?.spots[j]];
        if (!a || !b) continue;
        const need = 0.9 / (j * PIECE);
        const got = (b.x * a.z - b.z * a.x) / (Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z) || 1);
        if (got >= need) continue;
        const turn = (need - got) * 0.5;
        [a.x, a.z] = [a.x - a.z * turn, a.z + a.x * turn];
        [b.x, b.z] = [b.x + b.z * turn, b.z - b.x * turn];
      }
    }
    for (const leaf of book) {
      for (const spot of leaf.spots.slice(1)) {
        const floor = ground(spot.x);
        if (spot.z >= floor) continue;
        spot.z = floor;
        spot.wasX += (spot.x - spot.wasX) * 0.25;
        if (spot.wasZ < floor) spot.wasZ = floor;
      }
    }
  }
}
