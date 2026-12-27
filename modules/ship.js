import { prefersReducedMotion } from "./display.js";
import { ROCKET } from "./rocket.js";
const COAST = 0.4;
const TURN = [0.45, 0.7];
const BURN = 0.72;
const STEPS = 40;
function lean(done, heading) {
  const [from, to] = TURN;
  const turned = Math.min(1, Math.max(0, (done - from) / (to - from)));
  const eased = turned * turned * (3 - 2 * turned);
  return heading * (1 - eased);
}
function headingOf(from, to) {
  return Math.atan2(to.x - from.x, -(to.y - from.y)) * 180 / Math.PI;
}
const burns = (done) => done > 0 && done < COAST || done > BURN && done < 1;
function drop(across, arc) {
  const out = Math.min(1, Math.abs(across * 2 - 1));
  return arc * (1 - Math.sqrt(1 - out * out));
}
function mountShip(voyage) {
  const ship = voyage.querySelector("[data-ship]");
  const routes = Array.from(voyage.querySelectorAll("[data-route]"));
  if (!ship || routes.length === 0) return;
  ship.innerHTML = ROCKET;
  const flames = Array.from(ship.querySelectorAll(".rocket-flame, .rocket-core"));
  const { ViewTimeline } = globalThis;
  let flying = [];
  const plan = () => {
    flying.forEach((one) => one.cancel());
    flying = [];
    const route = routes.find((one) => getComputedStyle(one).display !== "none");
    const { offsetWidth: width, offsetHeight: height } = voyage;
    if (!route || width === 0) return;
    const length = route.getTotalLength();
    const ground = voyage.nextElementSibling;
    const [, arc = "0"] = (ground ? getComputedStyle(ground).borderTopLeftRadius : "").split(" ");
    const landing = drop(route.getPointAtLength(length).x / 100, parseFloat(arc) || 0);
    const at = (done) => {
      const { x, y } = route.getPointAtLength(length * done);
      const near = Math.max(0, (done - 0.8) / 0.2);
      return { x: x / 100 * width, y: y / 100 * height + (landing - ship.offsetHeight / 2) * near };
    };
    const pose = ({ x, y }, degrees) => `translate(${(x - ship.offsetWidth / 2).toFixed(1)}px, ${(y - ship.offsetHeight / 2).toFixed(1)}px) rotate(${degrees.toFixed(1)}deg)`;
    ship.style.transform = pose(at(1), 0);
    voyage.setAttribute("data-running", "");
    if (prefersReducedMotion() || !ViewTimeline) return;
    const all = height + window.innerHeight;
    const top = voyage.getBoundingClientRect().top + window.scrollY;
    const onScreen = (scrolled) => (scrolled - (top - window.innerHeight)) / all;
    const landsAt = Number(voyage.dataset["lands"] ?? 0.62);
    const start = Math.max(onScreen(0), 0.12);
    const end = onScreen(Math.max(top + height - window.innerHeight * landsAt, 1));
    if (end <= start) return;
    const when = (done) => Math.min(1, start + (end - start) * done);
    const poses = [];
    for (let step = 0; step <= STEPS; step += 1) {
      const done = step / STEPS;
      const [before, after] = [at(Math.max(0, done - 0.01)), at(Math.min(1, done + 0.01))];
      poses.push({ offset: when(done), transform: pose(at(done), lean(done, headingOf(before, after))) });
    }
    poses.unshift({ ...poses[0], offset: 0 });
    poses.push({ ...poses[poses.length - 1], offset: 1 });
    const fires = [];
    for (let step = 0; step <= STEPS; step += 1) {
      const done = step / STEPS;
      fires.push({ offset: when(done), opacity: burns(done) ? 1 : 0 });
    }
    fires.unshift({ offset: 0, opacity: 0 });
    fires.push({ offset: 1, opacity: 0 });
    const timeline = new ViewTimeline({ subject: voyage });
    const how = { timeline, fill: "both", easing: "linear" };
    flying = [ship.animate(poses, how), ...flames.map((flame) => flame.animate(fires, how))];
  };
  new ResizeObserver(plan).observe(voyage);
  document.addEventListener("display-change", plan);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", plan);
}
function mountShips() {
  document.querySelectorAll("[data-voyage]").forEach(mountShip);
}
export {
  burns,
  drop,
  headingOf,
  lean,
  mountShips
};
