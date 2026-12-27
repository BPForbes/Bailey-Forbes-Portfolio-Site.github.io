/** Numbers that look random and are the same on every visit. */
export function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Smooth noise in three dimensions, -1 to 1 (Perlin's gradient noise). */
export function makeNoise(seed: number): (x: number, y: number, z: number) => number {
  const roll = dice(seed);
  const order = Uint8Array.from({ length: 256 }, (_, index) => index);
  for (let index = 255; index > 0; index -= 1) {
    const other = Math.floor(roll() * (index + 1));
    [order[index], order[other]] = [order[other]!, order[index]!];
  }
  const table = new Uint8Array(512).map((_, index) => order[index & 255]!);
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const slope = (hash: number, x: number, y: number, z: number): number => {
    const h = hash & 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  };
  return (x, y, z) => {
    const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [fx, fy, fz] = [x - ix, y - iy, z - iz];
    const [X, Y, Z] = [ix & 255, iy & 255, iz & 255];
    const [u, v, w] = [fade(fx), fade(fy), fade(fz)];
    const a = table[X]! + Y;
    const b = table[X + 1]! + Y;
    const [aa, ab, ba, bb] = [table[a]! + Z, table[a + 1]! + Z, table[b]! + Z, table[b + 1]! + Z];
    const mix = (from: number, to: number, part: number): number => from + (to - from) * part;
    return mix(
      mix(
        mix(slope(table[aa]!, fx, fy, fz), slope(table[ba]!, fx - 1, fy, fz), u),
        mix(slope(table[ab]!, fx, fy - 1, fz), slope(table[bb]!, fx - 1, fy - 1, fz), u),
        v,
      ),
      mix(
        mix(slope(table[aa + 1]!, fx, fy, fz - 1), slope(table[ba + 1]!, fx - 1, fy, fz - 1), u),
        mix(slope(table[ab + 1]!, fx, fy - 1, fz - 1), slope(table[bb + 1]!, fx - 1, fy - 1, fz - 1), u),
        v,
      ),
      w,
    );
  };
}
