const CLUSTERS = 32;
const RINGS = 4;
const SECTORS = CLUSTERS / RINGS;
const INNER = 72;
const OUTER = 168;
const RING = (OUTER - INNER) / RINGS;
const CENTRE = [250, 220];
const PIVOT = [530, 330];
const ARM = 252;
const TAU = Math.PI * 2;
const SPAN = TAU / SECTORS;
const REACH = Math.hypot(PIVOT[0] - CENTRE[0], PIVOT[1] - CENTRE[1]);
const BASE = Math.atan2(PIVOT[1] - CENTRE[1], PIVOT[0] - CENTRE[0]);
function clusterPlace(cluster) {
  const ring = Math.floor(cluster / SECTORS);
  return { radius: OUTER - (ring + 0.5) * RING, angle: (cluster % SECTORS + 0.5) * SPAN };
}
function clusterAt(radius, angle) {
  if (radius <= INNER || radius >= OUTER) return null;
  const ring = Math.floor((OUTER - radius) / RING);
  const sector = Math.floor((angle % TAU + TAU) % TAU / SPAN) % SECTORS;
  return ring * SECTORS + sector;
}
function armAngle(radius) {
  return BASE - Math.acos((ARM * ARM + REACH * REACH - radius * radius) / (2 * ARM * REACH));
}
function headAt(arm) {
  return { x: PIVOT[0] - ARM * Math.cos(arm) - CENTRE[0], y: PIVOT[1] - ARM * Math.sin(arm) - CENTRE[1] };
}
function clusterPath(cluster) {
  const { radius, angle } = clusterPlace(cluster);
  const [out, into] = [radius + RING / 2 - 1.5, radius - RING / 2 + 1.5];
  const corner = (r, side) => {
    const a = angle + side * (SPAN / 2 - 2.5 / r);
    return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  };
  return `M${corner(out, -1)}A${out} ${out} 0 0 1 ${corner(out, 1)}L${corner(into, 1)}A${into} ${into} 0 0 0 ${corner(into, -1)}Z`;
}
export {
  ARM,
  CENTRE,
  CLUSTERS,
  INNER,
  OUTER,
  PIVOT,
  RING,
  RINGS,
  SECTORS,
  armAngle,
  clusterAt,
  clusterPath,
  clusterPlace,
  headAt
};
