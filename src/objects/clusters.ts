/**
 * Where the 32 clusters of the drawn disk lie, and where its arm must be to
 * reach one. Plain arithmetic, so it can be tested without a browser.
 *
 * Thirty-two is the number in the Flinstone page's own transcript ("Clusters:
 * 32 | Cluster Size: 512 bytes"). How they lie on the disk is the drawing's
 * choice: four rings of eight, the first at the outside.
 */
export const CLUSTERS = 32;
export const RINGS = 4;
export const SECTORS = CLUSTERS / RINGS;
/** The written part of the disk, from the hub outwards. */
export const INNER = 72;
export const OUTER = 168;
export const RING = (OUTER - INNER) / RINGS;

/** The disk's centre, the arm's pivot, and the arm's length to its head. */
export const CENTRE = [250, 220] as const;
export const PIVOT = [530, 330] as const;
export const ARM = 252;

const TAU = Math.PI * 2;
const SPAN = TAU / SECTORS;
const REACH = Math.hypot(PIVOT[0] - CENTRE[0], PIVOT[1] - CENTRE[1]);
const BASE = Math.atan2(PIVOT[1] - CENTRE[1], PIVOT[0] - CENTRE[0]);

/** The middle of a cluster: how far out, and at what angle on the disk. */
export function clusterPlace(cluster: number): { radius: number; angle: number } {
  const ring = Math.floor(cluster / SECTORS);
  return { radius: OUTER - (ring + 0.5) * RING, angle: ((cluster % SECTORS) + 0.5) * SPAN };
}

/** The cluster at a place on the disk, or null where nothing is written. */
export function clusterAt(radius: number, angle: number): number | null {
  if (radius <= INNER || radius >= OUTER) return null;
  const ring = Math.floor((OUTER - radius) / RING);
  const sector = Math.floor((((angle % TAU) + TAU) % TAU) / SPAN) % SECTORS;
  return ring * SECTORS + sector;
}

/** The arm's angle when its head is this far from the disk's centre. */
export function armAngle(radius: number): number {
  return BASE - Math.acos((ARM * ARM + REACH * REACH - radius * radius) / (2 * ARM * REACH));
}

/** Where the head is, measured from the disk's centre, when the arm is at an angle. */
export function headAt(arm: number): { x: number; y: number } {
  return { x: PIVOT[0] - ARM * Math.cos(arm) - CENTRE[0], y: PIVOT[1] - ARM * Math.sin(arm) - CENTRE[1] };
}

/** The outline of a cluster on a disk whose centre is 0, 0. */
export function clusterPath(cluster: number): string {
  const { radius, angle } = clusterPlace(cluster);
  const [out, into] = [radius + RING / 2 - 1.5, radius - RING / 2 + 1.5];
  const corner = (r: number, side: number): string => {
    const a = angle + side * (SPAN / 2 - 2.5 / r);
    return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  };
  return `M${corner(out, -1)}A${out} ${out} 0 0 1 ${corner(out, 1)}L${corner(into, 1)}A${into} ${into} 0 0 0 ${corner(into, -1)}Z`;
}
