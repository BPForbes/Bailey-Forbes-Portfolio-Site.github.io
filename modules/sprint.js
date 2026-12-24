import { prefersReducedMotion } from "./display.js";
const BOARD_STATES = ["backlog", "ready", "in_progress", "review", "qa", "security", "done"];
const LOOP_STOPS = {
  plan: 0.1,
  research: 0.2,
  code: 0.3,
  review: 0.4,
  qa: 0.6,
  security: 0.7,
  approve: 0.8,
  learn: 0.9
};
function isStop(value) {
  return Object.prototype.hasOwnProperty.call(LOOP_STOPS, value);
}
function isState(value) {
  return BOARD_STATES.includes(value);
}
function parseGoals(value) {
  const goals = /* @__PURE__ */ new Map();
  for (const part of value.trim().split(/\s+/)) {
    const [goal, state, extra] = part.split(":");
    if (!goal || state === void 0 || extra !== void 0 || !isState(state)) return void 0;
    goals.set(goal, state);
  }
  return goals;
}
function parseStep(stop, day, goals) {
  const parsed = parseGoals(goals);
  const dayNumber = Number(day);
  if (!isStop(stop) || parsed === void 0 || !Number.isInteger(dayNumber) || dayNumber < 1) return void 0;
  return { stop, day: dayNumber, goals: parsed };
}
function isLegalMove(from, to) {
  const start = BOARD_STATES.indexOf(from);
  const end = BOARD_STATES.indexOf(to);
  if (end === start || end === start + 1) return true;
  return to === "in_progress" && (from === "review" || from === "qa" || from === "security");
}
function travel(from, to, sentBack) {
  const delta = LOOP_STOPS[to] - LOOP_STOPS[from];
  if (delta === 0) return 0;
  if (sentBack) return delta > 0 ? delta - 1 : delta;
  return delta > 0 ? delta : delta + 1;
}
function travelBetween(steps, from, to) {
  const start = steps[from];
  const end = steps[to];
  if (!start || !end) return 0;
  if (to === from - 1) return 0 - travel(end.stop, start.stop, start.sentBack);
  return travel(start.stop, end.stop, to === from + 1 && end.sentBack);
}
function readingTime(text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3800, 1600 + words * 260);
}
const TRAVEL_MS = 900;
const easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
function el(tag, text, className) {
  const made = document.createElement(tag);
  made.textContent = text;
  if (className !== void 0) made.className = className;
  return made;
}
function mountSprint(figure) {
  const list = figure.querySelector("[data-sprint-steps]");
  const written = Array.from(figure.querySelectorAll("[data-sprint-steps] > li"));
  const writtenSteps = [];
  for (const item of written) {
    const step2 = parseStep(item.dataset.stop ?? "", item.dataset.day ?? "", item.dataset.goals ?? "");
    if (step2 === void 0) return void 0;
    writtenSteps.push(step2);
  }
  const path = figure.querySelector("[data-loop-path]");
  const token = figure.querySelector("[data-loop-token]");
  const controls = figure.querySelector("[data-sprint-controls]");
  const back = figure.querySelector("[data-sprint-back]");
  const next = figure.querySelector("[data-sprint-next]");
  const play = figure.querySelector("[data-sprint-play]");
  const playLabel = figure.querySelector("[data-sprint-play-label]");
  const count = figure.querySelector("[data-sprint-count]");
  const status = figure.querySelector("[data-sprint-status]");
  if (writtenSteps.length === 0 || !list || !path || !token || !controls || !back || !next || !play || !playLabel || !count || !status) return void 0;
  const stops = new Map(
    Array.from(figure.querySelectorAll("[data-loop-stop]")).map((el2) => [el2.dataset.loopStop ?? "", el2])
  );
  const columns = new Map(
    Array.from(figure.querySelectorAll("[data-board-state]")).map((el2) => [el2.dataset.boardState ?? "", el2])
  );
  const writtenCards = Array.from(figure.querySelectorAll("[data-goal]")).sort(
    (a, b) => (a.dataset.goal ?? "").localeCompare(b.dataset.goal ?? "")
  );
  const days = Array.from(figure.querySelectorAll("[data-sprint-day]"));
  const length = path.getTotalLength();
  let items = written;
  let steps = writtenSteps;
  let cards = writtenCards;
  let index = 0;
  let more = false;
  let held = false;
  let target = LOOP_STOPS[steps[0]?.stop ?? "plan"];
  let drawn = target;
  let frame = 0;
  let timer = 0;
  let playing = false;
  let taken = false;
  let visible = false;
  const placeToken = (at) => {
    drawn = at;
    const point = path.getPointAtLength((at % 1 + 1) % 1 * length);
    token.setAttribute("transform", `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`);
  };
  const moveToken = (delta) => {
    window.cancelAnimationFrame(frame);
    target += delta;
    const from = drawn;
    const end = target;
    if (end === from || prefersReducedMotion()) {
      placeToken(end);
      return;
    }
    const started = performance.now();
    const draw = (now) => {
      const t = Math.min(1, Math.max(0, (now - started) / TRAVEL_MS));
      placeToken(from + (end - from) * easeInOut(t));
      if (t < 1) frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
  };
  const moveCards = (step2, animate) => {
    const before = new Map(cards.map((card) => [card, card.getBoundingClientRect()]));
    for (const card of cards) {
      const column = columns.get(step2.goals.get(card.dataset.goal ?? "") ?? "");
      const list2 = column?.querySelector("[data-board-cards]");
      if (list2) list2.append(card);
    }
    if (!animate) return;
    for (const card of cards) {
      const was = before.get(card);
      const is = card.getBoundingClientRect();
      if (!was || was.left === is.left && was.top === is.top) continue;
      card.animate(
        [{ transform: `translate(${was.left - is.left}px, ${was.top - is.top}px)` }, { transform: "none" }],
        { duration: 520, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" }
      );
    }
  };
  const setPlaying = (on) => {
    playing = on;
    held = false;
    window.clearTimeout(timer);
    play.dataset.state = on ? "playing" : "paused";
    playLabel.textContent = on ? "Pause" : index === steps.length - 1 && !more ? "Replay" : "Play";
    if (on) schedule();
  };
  const placeOf = (at) => `Step ${at + 1}${more ? "" : ` of ${steps.length}`}`;
  const show = (to, announce) => {
    const step2 = steps[to];
    const item = items[to];
    if (!step2 || !item) return;
    const route = steps.map((each, at) => ({ stop: each.stop, sentBack: items[at]?.hasAttribute("data-sent-back") ?? false }));
    moveToken(travelBetween(route, index, to));
    index = to;
    figure.toggleAttribute("data-is-sent-back", item.hasAttribute("data-sent-back"));
    for (const [name, el2] of stops) el2.toggleAttribute("data-current", name === step2.stop);
    items.forEach((el2, at) => el2.toggleAttribute("data-current", at === to));
    days.forEach((el2, at) => {
      el2.toggleAttribute("data-current", at + 1 === step2.day);
      if (at + 1 === step2.day) el2.setAttribute("aria-current", "step");
      else el2.removeAttribute("aria-current");
      el2.toggleAttribute("data-past", at + 1 < step2.day);
    });
    moveCards(step2, !prefersReducedMotion());
    count.textContent = `${placeOf(to)} \xB7 day ${step2.day}`;
    const focused = document.activeElement;
    back.disabled = to === 0;
    next.disabled = to === steps.length - 1;
    if (focused === back && back.disabled) next.focus();
    if (focused === next && next.disabled) back.focus();
    if (announce) {
      const words = Array.from(item.children, (part) => (part.textContent ?? "").replace(/\s+/g, " ").trim().replace(/\.$/, ""));
      status.textContent = `${placeOf(to)}. ${words.join(". ")}.`;
    }
  };
  function schedule() {
    timer = window.setTimeout(() => {
      if (!playing) return;
      if (index >= steps.length - 1) {
        if (more) held = true;
        else setPlaying(false);
        return;
      }
      show(index + 1, false);
      if (index === steps.length - 1 && !more) setPlaying(false);
      else schedule();
    }, readingTime(items[index]?.textContent ?? ""));
  }
  const step = (by) => {
    taken = true;
    setPlaying(false);
    show(Math.min(steps.length - 1, Math.max(0, index + by)), true);
    setPlaying(false);
  };
  back.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  play.addEventListener("click", () => {
    taken = true;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index === steps.length - 1 && !more) show(0, false);
    setPlaying(true);
  });
  const itemFor = (told) => {
    const item = el("li", "");
    item.dataset.stop = told.stop;
    item.dataset.day = String(told.day);
    item.toggleAttribute("data-sent-back", told.sentBack);
    item.append(el("strong", told.title), " ", el("span", told.note));
    return item;
  };
  const open = (nextItems, nextSteps, nextCards, waits) => {
    setPlaying(false);
    resume = false;
    for (const card of cards) card.remove();
    items = nextItems;
    steps = nextSteps;
    cards = nextCards;
    more = waits;
    list.replaceChildren(...items);
    status.textContent = "";
    index = 0;
    window.cancelAnimationFrame(frame);
    target = LOOP_STOPS[steps[0]?.stop ?? "plan"];
    placeToken(target);
    const opening = steps[0];
    if (opening) moveCards(opening, false);
    show(0, false);
    setPlaying(false);
  };
  const begin = () => {
    taken = false;
    if (!visible || prefersReducedMotion()) return;
    taken = true;
    setPlaying(true);
  };
  let resume = false;
  new IntersectionObserver(
    (entries) => {
      visible = entries.at(-1)?.isIntersecting ?? false;
      if (!visible) {
        resume = playing;
        if (playing) setPlaying(false);
        return;
      }
      if (prefersReducedMotion()) return;
      if (resume || !taken) {
        resume = false;
        taken = true;
        setPlaying(true);
      }
    },
    { threshold: 0.35 }
  ).observe(figure);
  figure.dataset.ready = "true";
  controls.hidden = false;
  count.hidden = false;
  open(written, writtenSteps, writtenCards, false);
  const onMotionChange = () => {
    if (!prefersReducedMotion()) return;
    if (playing) setPlaying(false);
    window.cancelAnimationFrame(frame);
    placeToken(target);
    for (const card of cards) for (const animation of card.getAnimations()) animation.cancel();
  };
  document.addEventListener("display-change", onMotionChange);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", onMotionChange);
  return {
    load: (goals, told, waits = false) => {
      open(told.map(itemFor), [...told], goals.map(({ id, title }) => {
        const card = el("li", title, "board-card");
        card.dataset.goal = id;
        return card;
      }), waits);
      begin();
    },
    extend: (told, waits = false) => {
      const waited = held;
      const added = told.map(itemFor);
      list.append(...added);
      items = [...items, ...added];
      steps = [...steps, ...told];
      more = waits;
      count.textContent = `${placeOf(index)} \xB7 day ${steps[index]?.day ?? 1}`;
      next.disabled = index === steps.length - 1;
      if (!waited || !playing) return;
      show(Math.min(index + 1, steps.length - 1), false);
      setPlaying(more || index < steps.length - 1);
    },
    reset: () => {
      open(written, writtenSteps, writtenCards, false);
      begin();
    }
  };
}
export {
  BOARD_STATES,
  LOOP_STOPS,
  isLegalMove,
  mountSprint,
  parseGoals,
  parseStep,
  readingTime,
  travel,
  travelBetween
};
