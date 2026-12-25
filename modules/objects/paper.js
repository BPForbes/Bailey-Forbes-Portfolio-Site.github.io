const WIDTH = 248;
const PIECES = 10;
const PIECE = WIDTH / PIECES;
const PILE = 11;
const ground = (x) => PILE * (1 - Math.exp(-Math.abs(x) / 20));
function lay(id, side) {
  const spots = Array.from({ length: PIECES + 1 }, (_, j) => {
    const x = side * j * PIECE * 0.995;
    const z = ground(x) + 1;
    return { x, z, wasX: x, wasZ: z };
  });
  return { id, spots };
}
const edgeOf = (leaf) => leaf.spots[PIECES] ?? { x: 0, z: 0 };
const onRight = (leaf) => edgeOf(leaf).x > 0;
const lift = (leaf) => Math.atan2(edgeOf(leaf).z, edgeOf(leaf).x);
const within = (value, low, high) => Math.min(high, Math.max(low, value));
function blow(book, wind, flutter, dt) {
  book.forEach((leaf, i) => {
    const right = onRight(leaf);
    const above = book[right ? i - 1 : i + 1];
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
function keepShape(spots) {
  const stiffen = (j, back, least, much) => {
    const [a, b] = [spots[j - back], spots[j]];
    if (!a || !b) return;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const apart = Math.hypot(dx, dz) || 1;
    if (apart >= least) return;
    const by = (apart - least) / apart * much;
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
    const by = (apart - PIECE) / apart * (j === 1 ? 1 : 0.5);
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
function settle(book) {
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
export {
  PIECES,
  PILE,
  WIDTH,
  blow,
  ground,
  lay,
  lift,
  onRight,
  settle
};
