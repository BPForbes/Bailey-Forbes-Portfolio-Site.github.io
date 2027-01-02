import { icon } from "../icons.js";
import { prefersReducedMotion } from "../display.js";
const TAU = Math.PI * 2;
const STEP = 1 / 120;
const SETTLE = 1.6;
const TO_REST = 3;
const LEAN = 5;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (value, to, rate, dt) => to + (value - to) * Math.exp(-rate * dt);
const between = (low, high) => low + Math.random() * (high - low);
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
class Spring {
  constructor(at, stiffness = 120, damping = 14) {
    this.stiffness = stiffness;
    this.damping = damping;
    this.x = at;
    this.to = at;
  }
  stiffness;
  damping;
  x;
  to;
  v = 0;
  step(dt) {
    this.v += ((this.to - this.x) * this.stiffness - this.v * this.damping) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}
const running = [];
let frame = 0;
let last = 0;
function wake() {
  if (frame === 0) frame = requestAnimationFrame(tick);
}
function advance(one, seconds) {
  one.owed += seconds;
  while (one.owed >= STEP) {
    one.owed -= STEP;
    one.stage.t += STEP;
    one.object.step(STEP);
  }
}
function tick(now) {
  frame = 0;
  const dt = last === 0 ? STEP : Math.min(0.05, (now - last) / 1e3);
  last = now;
  let busy = false;
  for (const one of running) {
    if (!one.seen) continue;
    one.stage.auto = !one.paused && !prefersReducedMotion();
    if (!one.stage.auto && one.held === 0 && one.settle <= 0) continue;
    busy = true;
    if (one.held === 0) one.settle -= dt;
    advance(one, dt);
    one.object.draw();
  }
  if (busy) wake();
  else last = 0;
}
function rest(one) {
  one.stage.auto = false;
  one.settle = 0;
  advance(one, TO_REST);
  one.object.draw();
}
function mountStage(host, kind) {
  const el = host.querySelector("[data-object-stage]");
  const note = host.querySelector("[data-object-note]");
  if (!el || !note) return;
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", kind.label);
  el.innerHTML = `<div class="object-body" style="--w: ${kind.width}; --h: ${kind.height}">${kind.markup}</div>`;
  const body = el.firstElementChild;
  if (kind.controls !== void 0) {
    const place = host.querySelector("[data-object-controls]");
    if (place) place.innerHTML = kind.controls;
  }
  const fits = [];
  const find = (selector) => {
    const found = host.querySelector(selector);
    if (!found) throw new Error(`Moving object is missing ${selector}`);
    return found;
  };
  const touched = () => {
    if (prefersReducedMotion() && one.held === 0) {
      if (one.started) rest(one);
      return;
    }
    one.settle = SETTLE;
    wake();
  };
  const stage = {
    el: body,
    t: 0,
    auto: !prefersReducedMotion(),
    get calm() {
      return prefersReducedMotion();
    },
    find,
    findAll: (selector) => Array.from(host.querySelectorAll(selector)),
    say(text) {
      if (note.textContent !== text) note.textContent = text;
    },
    touched,
    at(event) {
      const box = body.getBoundingClientRect();
      return {
        x: (event.clientX - box.left) / box.width * kind.width,
        y: (event.clientY - box.top) / box.height * kind.height
      };
    },
    canvas(canvas, [x, y, width, height]) {
      const pen = canvas.getContext("2d");
      if (!pen) throw new Error("No canvas to draw on");
      const fit = () => {
        const scale = Math.min(window.devicePixelRatio || 1, 2) * body.clientWidth / kind.width;
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        pen.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
      };
      fits.push(fit);
      fit();
      return pen;
    },
    hold({ grip, button, down, move, up, press, nudge }) {
      let id = null;
      grip.addEventListener("pointerdown", (raw) => {
        const event = raw;
        if (event.button !== 0 || id !== null) return;
        id = event.pointerId;
        grip.setPointerCapture(id);
        one.held += 1;
        body.classList.add("is-held");
        touched();
        wake();
        down?.(stage.at(event));
      });
      grip.addEventListener("pointermove", (raw) => {
        const event = raw;
        if (event.pointerId === id) move?.(stage.at(event), event.pointerType !== "mouse");
      });
      const end = (raw) => {
        if (raw.pointerId !== id) return;
        id = null;
        one.held -= 1;
        if (one.held === 0) body.classList.remove("is-held");
        up?.(raw.type === "pointercancel");
        touched();
      };
      grip.addEventListener("pointerup", end);
      grip.addEventListener("pointercancel", end);
      button.addEventListener("click", (event) => {
        if (event.detail !== 0) return;
        press();
        touched();
      });
      button.addEventListener("keydown", (event) => {
        const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!way) return;
        event.preventDefault();
        nudge(way[0], way[1]);
        touched();
      });
    }
  };
  const one = {
    stage,
    object: kind.run(stage),
    seen: false,
    started: false,
    paused: false,
    held: 0,
    owed: 0,
    settle: 0
  };
  running.push(one);
  const pause = document.createElement("button");
  pause.type = "button";
  pause.className = "object-pause";
  const showPause = () => {
    pause.innerHTML = `${icon(one.paused ? "play" : "pause")}<span class="visually-hidden">${one.paused ? "Play" : "Pause"} the animation</span>`;
    pause.hidden = prefersReducedMotion();
  };
  pause.addEventListener("click", () => {
    one.paused = !one.paused;
    one.settle = 0;
    showPause();
    wake();
  });
  showPause();
  host.append(pause);
  el.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || one.held > 0 || prefersReducedMotion()) return;
    const box = el.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    body.style.transform = `perspective(60rem) rotateX(${(-y * LEAN).toFixed(2)}deg) rotateY(${(x * LEAN).toFixed(2)}deg)`;
  });
  el.addEventListener("pointerleave", () => {
    if (one.held === 0) body.style.transform = "";
  });
  new IntersectionObserver(
    (entries) => {
      one.seen = entries[entries.length - 1]?.isIntersecting ?? false;
      if (one.seen && !one.started) {
        one.started = true;
        one.stage.auto = !prefersReducedMotion();
        advance(one, one.object.lead ?? 0);
        if (!one.stage.auto) advance(one, TO_REST);
        one.object.draw();
      }
      if (one.seen) wake();
    },
    { rootMargin: "80px" }
  ).observe(el);
  new ResizeObserver(() => {
    for (const fit of fits) fit();
    one.object.resized?.();
    if (one.started) one.object.draw();
  }).observe(body);
  const motionChanged = () => {
    showPause();
    body.style.transform = "";
    if (prefersReducedMotion()) {
      if (one.started) rest(one);
    } else wake();
  };
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", motionChanged);
  new MutationObserver(motionChanged).observe(document.documentElement, { attributeFilter: ["data-motion"] });
}
export {
  Spring,
  TAU,
  between,
  clamp,
  ease,
  mountStage,
  turnTo
};
