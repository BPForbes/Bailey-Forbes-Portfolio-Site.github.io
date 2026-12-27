import { prefersReducedMotion } from "./display.js";
import { ROCKET } from "./rocket.js";

/**
 * The rocket between two places on the home page. It goes as far along its route
 * as you have scrolled: you fly it. The scrolling itself is the browser's own and
 * nothing holds it, the rocket carries no words, and nothing on the page moves
 * for it.
 *
 * It leaves nose first, turns round half way, and comes down tail first with the
 * engine burning, as a rocket does that means to land.
 *
 * The route is a path in the HTML, in hundredths of its section, one for a wide
 * page and one for a narrow. Script measures it once per layout and hands the
 * browser an animation tied to the scrolling, so no script runs while you
 * scroll. With reduced motion, or without scroll timelines, it has landed.
 */

/** Where the engine goes off, where the rocket has turned, and where the engine is back on. */
const COAST = 0.4;
const TURN = [0.45, 0.7] as const;
const BURN = 0.72;
const STEPS = 40;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The nose at `done` of the way, in degrees from upright, where the route heads `heading`. */
export function lean(done: number, heading: number): number {
  const [from, to] = TURN;
  const turned = Math.min(1, Math.max(0, (done - from) / (to - from)));
  const eased = turned * turned * (3 - 2 * turned);
  return heading * (1 - eased);
}

/** Which way a route heads, 180 being straight down, on the side it leans to: never a turn the long way round. */
export function headingOf(from: Point, to: Point): number {
  return (Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI;
}

/** Whether the engine burns at `done` of the way. */
export const burns = (done: number): boolean => (done > 0 && done < COAST) || (done > BURN && done < 1);

interface Timelines {
  readonly ViewTimeline?: new (options: { subject: Element }) => AnimationTimeline;
}

/** How far the ground's round edge has dropped at `across`, 0 to 1, where it is `arc` pixels high in all. */
export function drop(across: number, arc: number): number {
  const out = Math.min(1, Math.abs(across * 2 - 1));
  return arc * (1 - Math.sqrt(1 - out * out));
}

function mountShip(voyage: HTMLElement): void {
  const ship = voyage.querySelector<HTMLElement>("[data-ship]");
  const routes = Array.from(voyage.querySelectorAll<SVGPathElement>("[data-route]"));
  if (!ship || routes.length === 0) return;
  ship.innerHTML = ROCKET;
  const flames = Array.from(ship.querySelectorAll<SVGElement>(".rocket-flame, .rocket-core"));
  const { ViewTimeline } = globalThis as Timelines;
  let flying: Animation[] = [];

  const plan = (): void => {
    flying.forEach((one) => one.cancel());
    flying = [];
    const route = routes.find((one) => getComputedStyle(one).display !== "none");
    const { offsetWidth: width, offsetHeight: height } = voyage;
    if (!route || width === 0) return;
    const length = route.getTotalLength();
    const ground = voyage.nextElementSibling;
    const [, arc = "0"] = (ground ? getComputedStyle(ground).borderTopLeftRadius : "").split(" ");
    const landing = drop(route.getPointAtLength(length).x / 100, parseFloat(arc) || 0);
    const at = (done: number): Point => {
      const { x, y } = route.getPointAtLength(length * done);
      // The route ends on the ground, which is round, and there the rocket stands on it.
      const near = Math.max(0, (done - 0.8) / 0.2);
      return { x: (x / 100) * width, y: (y / 100) * height + (landing - ship.offsetHeight / 2) * near };
    };
    const pose = ({ x, y }: Point, degrees: number): string =>
      `translate(${(x - ship.offsetWidth / 2).toFixed(1)}px, ${(y - ship.offsetHeight / 2).toFixed(1)}px) rotate(${degrees.toFixed(1)}deg)`;
    ship.style.transform = pose(at(1), 0);
    voyage.setAttribute("data-running", "");
    if (prefersReducedMotion() || !ViewTimeline) return;

    // The timeline runs from the voyage's first line on the screen to its last.
    const all = height + window.innerHeight;
    const top = voyage.getBoundingClientRect().top + window.scrollY;
    const onScreen = (scrolled: number): number => (scrolled - (top - window.innerHeight)) / all;
    const landsAt = Number(voyage.dataset["lands"] ?? 0.62);
    const start = Math.max(onScreen(0), 0.12);
    const end = onScreen(Math.max(top + height - window.innerHeight * landsAt, 1));
    if (end <= start) return;
    const when = (done: number): number => Math.min(1, start + (end - start) * done);

    const poses: Keyframe[] = [];
    for (let step = 0; step <= STEPS; step += 1) {
      const done = step / STEPS;
      const [before, after] = [at(Math.max(0, done - 0.01)), at(Math.min(1, done + 0.01))];
      poses.push({ offset: when(done), transform: pose(at(done), lean(done, headingOf(before, after))) });
    }
    poses.unshift({ ...poses[0], offset: 0 });
    poses.push({ ...poses[poses.length - 1], offset: 1 });
    const fires: Keyframe[] = [];
    for (let step = 0; step <= STEPS; step += 1) {
      const done = step / STEPS;
      fires.push({ offset: when(done), opacity: burns(done) ? 1 : 0 });
    }
    fires.unshift({ offset: 0, opacity: 0 });
    fires.push({ offset: 1, opacity: 0 });

    const timeline = new ViewTimeline({ subject: voyage });
    const how: KeyframeAnimationOptions = { timeline, fill: "both", easing: "linear" };
    flying = [ship.animate(poses, how), ...flames.map((flame) => flame.animate(fires, how))];
  };

  new ResizeObserver(plan).observe(voyage);
  document.addEventListener("display-change", plan);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", plan);
}

export function mountShips(): void {
  document.querySelectorAll<HTMLElement>("[data-voyage]").forEach(mountShip);
}
