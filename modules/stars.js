import { STARS } from "./star-catalogue.js";
const HOME = { latitude: 38.398, longitude: -85.755 };
const DEGREE = Math.PI / 180;
const stars = STARS.split(" ").map((entry) => {
  const [ra = 0, dec = 0, magnitude = 0] = entry.split(",").map((tenths) => Number(tenths) / 10);
  return { ra, dec, magnitude };
});
function siderealTime(when) {
  const days = when.getTime() / 864e5 + 24405875e-1 - 2451545;
  return ((280.46061837 + 360.98564736629 * days) % 360 + 360) % 360;
}
function bearingOf({ ra, dec }, when) {
  const hour = (siderealTime(when) + HOME.longitude - ra) * DEGREE;
  const [d, l] = [dec * DEGREE, HOME.latitude * DEGREE];
  const altitude = Math.asin(Math.sin(d) * Math.sin(l) + Math.cos(d) * Math.cos(l) * Math.cos(hour));
  const azimuth = Math.atan2(-Math.cos(d) * Math.sin(hour), Math.sin(d) * Math.cos(l) - Math.cos(d) * Math.sin(l) * Math.cos(hour));
  return { altitude: altitude / DEGREE, azimuth: (azimuth / DEGREE + 360) % 360 };
}
function flatten({ altitude, azimuth }, towards) {
  const [a, a0, turn] = [altitude * DEGREE, towards.altitude * DEGREE, (azimuth - towards.azimuth) * DEGREE];
  const ahead = Math.sin(a0) * Math.sin(a) + Math.cos(a0) * Math.cos(a) * Math.cos(turn);
  if (ahead < 0) return void 0;
  const scale = 2 / (1 + ahead);
  return [
    scale * Math.cos(a) * Math.sin(turn),
    scale * (Math.cos(a0) * Math.sin(a) - Math.sin(a0) * Math.cos(a) * Math.cos(turn))
  ];
}
const VIEWS = {
  south: { altitude: 38, azimuth: 180 },
  north: { altitude: 42, azimuth: 0 },
  east: { altitude: 40, azimuth: 90 }
};
const SIZES = [
  [0.6, 5],
  [1.7, 3.8],
  [2.7, 2.8],
  [9, 1.9]
];
const APART = 8;
function draw(sky) {
  const box = sky.getBoundingClientRect();
  if (box.width === 0) return;
  const view = VIEWS[sky.dataset["stars"] ?? ""] ?? VIEWS["south"];
  const scale = Math.max(box.width, box.height) / 2.2;
  const words = Array.from(sky.parentElement?.querySelectorAll("[data-clear]") ?? [], (el) => el.getBoundingClientRect());
  const paths = SIZES.map(() => "");
  const now = /* @__PURE__ */ new Date();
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
  sky.innerHTML = paths.map((d, index) => d === "" ? "" : `<path d="${d}" stroke-width="${SIZES[index][1]}" />`).join("");
}
function mountStars() {
  document.querySelectorAll("svg[data-stars]").forEach((sky) => {
    new ResizeObserver(() => draw(sky)).observe(sky);
  });
}
export {
  bearingOf,
  flatten,
  mountStars,
  siderealTime,
  stars
};
