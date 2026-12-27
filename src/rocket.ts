import { prefersReducedMotion } from "./display.js";
import { choose } from "./picker.js";

/**
 * The rocket in the Experience section. The career is a constellation: a star for
 * each stop, joined in order, and the rocket flies along the lines.
 *
 * The stops are radio buttons and the stylesheet opens the one that is
 * chosen; src/picker.ts slides them where a stop opens in place. So this
 * module only flies the rocket: it lights the engine, climbs or comes back
 * down to the stop, always nose up, and shuts the engine off on arrival. It can
 * also be picked up and dragged; let go, it settles at the nearest stop and
 * chooses it.
 *
 * Only the way up or down the page is flown. How far to the side the rocket is
 * follows from that: it is on the line between two stars.
 *
 * One loop owns the position, so a new stop picked half way redirects a
 * moving rocket without a jump. It runs only while something moves. With
 * reduced motion the rocket is at its stop, engine off, with nothing between.
 */

/** The drawing. Its box is the rocket itself: the flame hangs out below. */
export const ROCKET = `<svg class="rocket-art" viewBox="0 0 48 60" aria-hidden="true" focusable="false">
  <path class="rocket-flame" d="M16 57h16c0 9-4 13-8 19-4-6-8-10-8-19z" /><path class="rocket-core" d="M20 57h8c0 5-2 7-4 11-2-4-4-6-4-11z" />
  <path class="rocket-fin" d="M13 34 4 47v11l10-6zM35 34l9 13v11l-10-6z" />
  <path class="rocket-hull" d="M24 2c8 7 12 17 12 28 0 9-2 17-5 25H17c-3-8-5-16-5-25C12 19 16 9 24 2z" />
  <path class="rocket-shade" d="M24 2c8 7 12 17 12 28 0 9-2 17-5 25h-5c3-8 4-16 4-25 0-11-2-21-6-28z" />
  <path class="rocket-fin" d="M24 2c4 3.5 7 8 9 13H15c2-5 5-9.5 9-13zM16 53h16l-1.5 5h-13z" />
  <circle class="rocket-window" cx="24" cy="29" r="5" />
</svg>`;

/** Pixels a second. Six stops take under two seconds. */
const TOP_SPEED = 540;
/** Pixels a second, each second: how hard it pulls away, and how hard it brakes. */
const PULL = 1000;
const BRAKE = 760;
/** The last few pixels are taken in proportion to what is left, so it lands softly. */
const LANDING = 8;
/** The engine burns this long before the rocket leaves. */
const IGNITION_MS = 170;
/** A finger that rests on the rocket this long picks it up; one that is off sooner was scrolling. */
const RESTS_MS = 180;
/** How far a resting finger may tremble, in pixels. */
const TREMBLE = 8;
/** The first flight of a visit starts at most this far below its stop, so nobody waits for it. */
const FIRST_FLIGHT = 560;

/**
 * One step of the flight: speed up to the limit, then slow down in time to stop
 * at the goal. Returns the new position and speed.
 */
export function step(at: number, goal: number, speed: number, dt: number): [number, number] {
  const left = goal - at;
  const far = Math.abs(left);
  const wanted = Math.sign(left) * Math.min(TOP_SPEED, Math.sqrt(2 * BRAKE * far), LANDING * far);
  const limit = (Math.abs(wanted) > Math.abs(speed) ? PULL : BRAKE * 2) * dt;
  const next = speed + Math.min(limit, Math.max(-limit, wanted - speed));
  return [at + next * dt, next];
}

/** Where the stars stand across the sky, from the newest down, as a part of its width. */
const ACROSS = [0.68, 0.3, 0.62, 0.36, 0.72, 0.32, 0.5];
/** A rocket in flight leans along its line by this part of the line's own slope. */
const LEAN = 0.6;

export interface Dot {
  readonly x: number;
  readonly y: number;
}

/** The place on the lines between `dots`, which go down the page, level with `y`: how far across, and how the line leans there, in degrees from upright. */
export function onLine(dots: readonly Dot[], y: number): readonly [x: number, slope: number] {
  const first = dots[0];
  if (!first) return [0, 0];
  if (y <= first.y) return [first.x, 0];
  for (let index = 1; index < dots.length; index += 1) {
    const [above, below] = [dots[index - 1]!, dots[index]!];
    if (y > below.y) continue;
    const part = (y - above.y) / (below.y - above.y || 1);
    return [above.x + (below.x - above.x) * part, (Math.atan2(above.x - below.x, below.y - above.y) * 180) / Math.PI];
  }
  return [dots[dots.length - 1]!.x, 0];
}

/** One loop that owns the position of a rocket. */
interface Flight {
  /** Where the rocket is, in pixels from the top of its sky. */
  readonly at: number;
  /** Whether it is on its way somewhere. */
  readonly busy: boolean;
  /** Stand somewhere with no flight: first layout, a resize, larger text. */
  put(where: number): void;
  /** Fly somewhere, leaving after `wait` milliseconds. A moving rocket changes course. */
  to(where: number, wait?: number): void;
  /** Follow a pointer. */
  drag(where: number): void;
}

/**
 * Fly a rocket. `draw` places it and hears how fast it goes; `moving` is told
 * when it leaves and when it arrives, which is when the engine starts and
 * stops. With reduced motion it is simply there.
 */
function createFlight(on: { draw(at: number, speed: number): void; moving(yes: boolean): void }): Flight {
  let at = 0;
  let speed = 0;
  let goal = 0;
  let frame = 0;
  let previous = 0;
  let leaveAt = 0;

  const halt = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    speed = 0;
  };
  const put = (where: number): void => {
    halt();
    at = goal = where;
    on.draw(at, speed);
    on.moving(false);
  };
  const tick = (now: number): void => {
    const dt = Math.min(1 / 30, (now - previous) / 1000);
    previous = now;
    if (now >= leaveAt) {
      [at, speed] = step(at, goal, speed, dt);
      on.draw(at, speed);
      if (Math.abs(goal - at) < 0.5 && Math.abs(speed) < 8) {
        put(goal);
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  };

  return {
    get at() {
      return at;
    },
    get busy() {
      return frame !== 0;
    },
    put,
    to(where, wait = IGNITION_MS) {
      goal = where;
      if (prefersReducedMotion() || (Math.abs(goal - at) < 0.5 && speed === 0)) {
        put(goal);
        return;
      }
      if (frame !== 0) return;
      previous = performance.now();
      leaveAt = previous + wait;
      on.moving(true);
      frame = requestAnimationFrame(tick);
    },
    drag(where) {
      halt();
      at = where;
      on.draw(at, speed);
    },
  };
}

/** How long the flame is, 0 to 1: longer the faster it goes, and never quite still. */
function thrust(speed: number): number {
  const fast = Math.min(1, Math.abs(speed) / TOP_SPEED);
  return fast === 0 ? 0 : 0.35 + 0.55 * fast + 0.1 * Math.sin(performance.now() / 28);
}

export function mountRocket(): void {
  const root = document.querySelector<HTMLElement>("[data-flight]");
  const sky = root?.querySelector<HTMLElement>("[data-sky]");
  const rocket = root?.querySelector<HTMLElement>("[data-rocket]");
  const chart = root?.querySelector<SVGSVGElement>("[data-sky-chart]");
  const pad = root?.querySelector<HTMLElement>("[data-sky-pad]");
  if (!root || !sky || !rocket || !chart || !pad) return;

  const radios = Array.from(root.querySelectorAll<HTMLInputElement>('input[name="stop"]'));
  const stops = radios.map((radio) => radio.closest("label")).filter((label): label is HTMLLabelElement => label !== null);
  if (stops.length === 0 || stops.length !== radios.length) return;

  rocket.innerHTML = ROCKET;

  let held = false;
  /** Until it is first seen, the rocket waits further down, to climb from there. */
  let waiting = false;

  const chosen = (): number => Math.max(0, radios.findIndex((radio) => radio.checked));
  /** Where the rocket stands for a stop: level with the middle of its row. */
  const place = (index: number): number => {
    const stop = stops[index];
    return stop ? stop.offsetTop - sky.offsetTop + (stop.offsetHeight - rocket.offsetHeight) / 2 : 0;
  };
  /** The lowest stop that a topic filter has left: the launch pad is there. */
  const ground = (): number => place(stops.reduce((low, stop, index) => (stop.hidden ? low : index), 0));
  /** The stars of the stops that are left, in pixels, and the lines between them. */
  let dots: readonly Dot[] = [];
  const plot = (): void => {
    const left = stops.flatMap((stop, index) => (stop.hidden ? [] : [index]));
    dots = left.map((index) => ({ x: (ACROSS[index % ACROSS.length] ?? 0.5) * sky.offsetWidth, y: place(index) + rocket.offsetHeight / 2 }));
    const lines = dots.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
    chart.innerHTML =
      `<path class="chart-line" d="M${lines}" />` +
      dots.map(({ x, y }, index) => `<circle class="chart-star" data-stop="${left[index]}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" />`).join("") +
      `<circle class="chart-here" r="${(rocket.offsetHeight * 0.72).toFixed(1)}" />`;
    const last = dots[dots.length - 1];
    if (last) pad.style.transform = `translate3d(${last.x.toFixed(2)}px, ${(last.y + rocket.offsetHeight / 2).toFixed(2)}px, 0)`;
  };
  /** A ring round the star the rocket is at. */
  const mark = (at: number): void => {
    const [x] = onLine(dots, at + rocket.offsetHeight / 2);
    const ring = chart.querySelector(".chart-here");
    ring?.setAttribute("cx", x.toFixed(1));
    ring?.setAttribute("cy", (at + rocket.offsetHeight / 2).toFixed(1));
  };
  const nearest = (at: number): number => {
    let best = chosen();
    stops.forEach((stop, index) => {
      if (!stop.hidden && Math.abs(place(index) - at) < Math.abs(place(best) - at)) best = index;
    });
    return best;
  };

  /** While the rocket moves, the stop it is passing is lit. */
  const light = (index: number | undefined): void => {
    stops.forEach((stop, one) => stop.toggleAttribute("data-lit", one === index));
  };

  const flight = createFlight({
    draw(at, speed) {
      const [x, slope] = onLine(dots, at + rocket.offsetHeight / 2);
      const lean = slope * LEAN * Math.min(1, Math.abs(speed) / (TOP_SPEED / 2));
      rocket.style.transform = `translate3d(${(x - rocket.offsetWidth / 2).toFixed(2)}px, ${at.toFixed(2)}px, 0) rotate(${lean.toFixed(1)}deg)`;
      rocket.style.setProperty("--thrust", thrust(speed).toFixed(3));
      if (root.hasAttribute("data-moving")) light(nearest(at));
    },
    moving(yes) {
      root.toggleAttribute("data-moving", yes);
      if (yes) return;
      light(undefined);
      mark(flight.at);
    },
  });

  root.addEventListener("change", () => {
    waiting = false;
    // Let go after a drag, its engine is burning already.
    flight.to(place(chosen()), root.hasAttribute("data-moving") ? 0 : IGNITION_MS);
  });

  // Pick the rocket up and put it down at a stop. The buttons do the same job
  // for everyone else, so the rocket itself is hidden from assistive technology.
  let grip = 0;
  let from = 0;
  let resting = 0;
  let touchedAt = 0;
  const pickUp = (pointer: number, at: number): void => {
    held = true;
    waiting = false;
    from = flight.at;
    grip = at - from;
    flight.drag(from);
    rocket.setPointerCapture(pointer);
    rocket.classList.add("is-held");
  };
  rocket.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    // A finger may only be passing: a swipe that starts on the rocket scrolls the
    // page, as it does anywhere else. One that rests on it picks it up.
    if (event.pointerType !== "touch") {
      pickUp(event.pointerId, event.clientY);
      return;
    }
    touchedAt = event.clientY;
    resting = window.setTimeout(() => pickUp(event.pointerId, touchedAt), RESTS_MS);
  });
  rocket.addEventListener("touchmove", (event) => {
    if (held) {
      if (event.cancelable) event.preventDefault();
    } else if (Math.abs((event.touches[0]?.clientY ?? 0) - touchedAt) > TREMBLE) {
      window.clearTimeout(resting);
    }
  }, { passive: false });
  rocket.addEventListener("contextmenu", (event) => {
    if (held) event.preventDefault();
  });
  rocket.addEventListener("pointermove", (event) => {
    if (!held) return;
    const where = Math.min(ground(), Math.max(place(0), event.clientY - grip));
    if (Math.abs(where - from) > 3 && !prefersReducedMotion()) root.setAttribute("data-moving", "");
    flight.drag(where);
  });
  const letGo = (): void => {
    window.clearTimeout(resting);
    if (!held) return;
    held = false;
    rocket.classList.remove("is-held");
    const radio = radios[nearest(flight.at)];
    if (radio && !radio.checked) {
      choose(radio);
      radio.focus({ preventScroll: true });
    } else {
      flight.to(place(chosen()), 0);
    }
  };
  rocket.addEventListener("pointerup", letGo);
  rocket.addEventListener("pointercancel", letGo);
  rocket.addEventListener("dragstart", (event) => event.preventDefault());

  /** A new layout: a rocket on its way gets its new goal, one at rest is put there. */
  const settle = (): void => {
    plot();
    if (held) return;
    const goal = place(chosen());
    if (flight.busy) flight.to(goal);
    else flight.put(waiting ? Math.max(goal, Math.min(ground(), goal + FIRST_FLIGHT)) : goal);
  };

  const onMotionChange = (): void => {
    if (!prefersReducedMotion()) return;
    waiting = false;
    flight.put(place(chosen()));
  };
  document.addEventListener("display-change", onMotionChange);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", onMotionChange);

  waiting = onFirstSight(sky, () => {
    if (!waiting) return;
    waiting = false;
    flight.to(place(chosen()), 250);
  });
  new ResizeObserver(settle).observe(sky);
  settle();
  // From here on the rocket is where it should be, and shows (css/styles.css).
  root.setAttribute("data-running", "");
}

/**
 * Run once, the first time a good part of a sky is in view: that is when
 * its rocket leaves for the first flight, from where it waited. Returns whether
 * there will be one. There is none with reduced motion.
 */
function onFirstSight(sky: Element, run: () => void): boolean {
  if (prefersReducedMotion() || !("IntersectionObserver" in window)) return false;
  const watch = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      run();
    },
    { rootMargin: "0px 0px -35% 0px" },
  );
  watch.observe(sky);
  return true;
}
