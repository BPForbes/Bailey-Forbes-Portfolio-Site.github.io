import { STARS } from "./star-catalogue.js";

/**
 * The stars behind the night parts of the home page. They are the real ones: the
 * sky over Sellersburg, Indiana, at the moment the page is opened, each section
 * looking its own way. In daylight they are the stars behind the daylight.
 *
 * They are drawn once, and again only when their section changes size. Nothing
 * twinkles. A star never lies behind words: what holds text says so with
 * `data-clear`, and the stars there are left out.
 */

/** Sellersburg, Indiana, in degrees; west is negative. */
const HOME = { latitude: 38.398, longitude: -85.755 } as const;

const DEGREE = Math.PI / 180;

export interface Star {
  /** Right ascension and declination, in degrees. */
  readonly ra: number;
  readonly dec: number;
  readonly magnitude: number;
}

export interface Bearing {
  /** Height above the horizon, in degrees. */
  readonly altitude: number;
  /** Clockwise from north, in degrees. */
  readonly azimuth: number;
}

export const stars: readonly Star[] = STARS.split(" ").map((entry) => {
  const [ra = 0, dec = 0, magnitude = 0] = entry.split(",").map((tenths) => Number(tenths) / 10);
  return { ra, dec, magnitude };
});

/** Greenwich mean sidereal time, in degrees (Meeus, Astronomical Algorithms, 12.4). */
export function siderealTime(when: Date): number {
  const days = when.getTime() / 86_400_000 + 2_440_587.5 - 2_451_545;
  return (((280.46061837 + 360.98564736629 * days) % 360) + 360) % 360;
}

/** Where a star stands for somebody in Sellersburg. */
export function bearingOf({ ra, dec }: Pick<Star, "ra" | "dec">, when: Date): Bearing {
  const hour = (siderealTime(when) + HOME.longitude - ra) * DEGREE;
  const [d, l] = [dec * DEGREE, HOME.latitude * DEGREE];
  const altitude = Math.asin(Math.sin(d) * Math.sin(l) + Math.cos(d) * Math.cos(l) * Math.cos(hour));
  const azimuth = Math.atan2(-Math.cos(d) * Math.sin(hour), Math.sin(d) * Math.cos(l) - Math.cos(d) * Math.sin(l) * Math.cos(hour));
  return { altitude: altitude / DEGREE, azimuth: (azimuth / DEGREE + 360) % 360 };
}

/**
 * Lay a bearing flat, as seen by somebody who looks towards `towards`
 * (stereographic, so constellations keep their shape). Right and up are
 * positive; undefined is behind their back.
 */
export function flatten({ altitude, azimuth }: Bearing, towards: Bearing): readonly [number, number] | undefined {
  const [a, a0, turn] = [altitude * DEGREE, towards.altitude * DEGREE, (azimuth - towards.azimuth) * DEGREE];
  const ahead = Math.sin(a0) * Math.sin(a) + Math.cos(a0) * Math.cos(a) * Math.cos(turn);
  if (ahead < 0) return undefined;
  const scale = 2 / (1 + ahead);
  return [
    scale * Math.cos(a) * Math.sin(turn),
    scale * (Math.cos(a0) * Math.sin(a) - Math.sin(a0) * Math.cos(a) * Math.cos(turn)),
  ];
}

/** Which way a section looks. */
const VIEWS: Readonly<Record<string, Bearing>> = {
  south: { altitude: 38, azimuth: 180 },
  north: { altitude: 42, azimuth: 0 },
  east: { altitude: 40, azimuth: 90 },
};

/** Up to which magnitude, and how wide the dot is, in pixels. */
const SIZES = [
  [0.6, 5],
  [1.7, 3.8],
  [2.7, 2.8],
  [9, 1.9],
] as const;

/** How far a star keeps from words, in pixels. */
const APART = 8;

function draw(sky: SVGSVGElement): void {
  const box = sky.getBoundingClientRect();
  if (box.width === 0) return;
  const view = VIEWS[sky.dataset["stars"] ?? ""] ?? VIEWS["south"]!;
  // The longer side takes in about 115 degrees, a wide look around.
  const scale = Math.max(box.width, box.height) / 2.2;
  const words = Array.from(sky.parentElement?.querySelectorAll("[data-clear]") ?? [], (el) => el.getBoundingClientRect());
  const paths = SIZES.map(() => "");
  const now = new Date();
  for (const star of stars) {
    const flat = flatten(bearingOf(star, now), view);
    if (!flat) continue;
    const x = box.width / 2 + flat[0] * scale;
    const y = box.height / 2 - flat[1] * scale;
    if (x < 0 || y < 0 || x > box.width || y > box.height) continue;
    const [left, top] = [x + box.left, y + box.top];
    if (words.some((one) => left > one.left - APART && left < one.right + APART && top > one.top - APART && top < one.bottom + APART)) continue;
    const size = SIZES.findIndex(([magnitude]) => star.magnitude <= magnitude);
    paths[size] += `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
  }
  sky.innerHTML = paths.map((d, index) => (d === "" ? "" : `<path d="${d}" stroke-width="${SIZES[index]![1]}" />`)).join("");
}

export function mountStars(): void {
  document.querySelectorAll<SVGSVGElement>("svg[data-stars]").forEach((sky) => {
    new ResizeObserver(() => draw(sky)).observe(sky);
  });
}
