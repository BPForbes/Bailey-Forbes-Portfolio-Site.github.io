import { prefersReducedMotion } from "../display.js";
import { nextStop, neighbours, placeFor, stopName, STOPS, PLACES } from "./places.js";
import { Space } from "./scene.js";
import { historyList, historyOf, pageParts, wordsFor } from "./words.js";
const TAP_MS = 230;
const TAP_PX = 12;
const NAMES = 7;
const KEYS = {
  ArrowLeft: [-1, 0],
  a: [-1, 0],
  ArrowRight: [1, 0],
  d: [1, 0],
  ArrowUp: [0, 1],
  w: [0, 1],
  ArrowDown: [0, -1],
  s: [0, -1]
};
const button = (text, className, press) => {
  const made = document.createElement("button");
  made.type = "button";
  made.className = className;
  made.textContent = text;
  made.addEventListener("click", press);
  return made;
};
async function createCockpit(leave, detail) {
  const root = document.createElement("div");
  root.className = "cockpit";
  root.innerHTML = `
    <canvas class="cockpit-view" tabindex="0" role="application" aria-label="Space scene. Steer with the arrow keys, start and stop the engine with Space. Every place is also on the star map."></canvas>
    <div class="cockpit-start"></div>
    <div class="cockpit-names"></div>
    <section class="cockpit-panel" aria-labelledby="cockpit-title" hidden>
      <div class="cockpit-head"><div><p class="cockpit-when" hidden></p><h2 id="cockpit-title" tabindex="-1"></h2></div></div>
      <div class="cockpit-words"></div>
    </section>
    <p class="cockpit-hint" hidden></p>
    <div class="cockpit-foot"></div>
    <p class="visually-hidden" role="status" data-cockpit-status></p>`;
  const find = (selector) => root.querySelector(selector);
  const canvas = find("canvas");
  const names = find(".cockpit-names");
  const panel = find(".cockpit-panel");
  const title = find("#cockpit-title");
  const when = find(".cockpit-when");
  const words = find(".cockpit-words");
  const hint = find(".cockpit-hint");
  const foot = find(".cockpit-foot");
  const status = find("[data-cockpit-status]");
  const opening = wordsFor(PLACES[0]);
  const h1 = document.createElement("h1");
  h1.textContent = opening.title;
  const start = find(".cockpit-start");
  start.append(h1, opening.body);
  const visited = /* @__PURE__ */ new Set();
  let sights = [];
  let shown;
  let last;
  let asked = false;
  const tags = /* @__PURE__ */ new Map();
  for (const place of PLACES) {
    const tag = button("", "cockpit-name", () => go(place));
    tag.append(place.year === void 0 ? "" : `${place.year} `, stopLabel(place));
    if (place.year !== void 0) tag.dataset["star"] = "";
    tag.hidden = true;
    names.append(tag);
    tags.set(place, tag);
  }
  function stopLabel(place) {
    return place.name;
  }
  const name = (seen) => {
    sights = seen;
    const taken = [];
    const show2 = /* @__PURE__ */ new Set();
    const shield = root.hasAttribute("data-start") ? start : panel.hidden ? void 0 : panel;
    const free = shield?.getBoundingClientRect();
    const box = root.getBoundingClientRect();
    for (const sight of seen) {
      const { place, x, y, radius, distance } = sight;
      if (show2.size >= NAMES || place === shown || space.jumping) break;
      if (place.of !== void 0 && distance > 520 && place.id !== "stop-now") continue;
      const tag = tags.get(place);
      const text = place.id === "stop-now" && distance > 520 ? "Experience" : `${place.year === void 0 ? "" : `${place.year} \xB7 `}${place.name}`;
      if (tag.textContent !== text) tag.textContent = text;
      const wide = text.length * 8.4 + 26;
      const left = Math.min(box.width - wide - 6, Math.max(6, x - wide / 2));
      const top = y + Math.min(radius, box.height / 3) + 8;
      if (top > box.height - 124 || top < 6) continue;
      const spot = [left, top, left + wide, top + 44];
      if (taken.some((one) => spot[0] < one[2] && spot[2] > one[0] && spot[1] < one[3] && spot[3] > one[1])) continue;
      if (free && spot[2] > free.left - box.left && spot[0] < free.right - box.left && spot[3] > free.top - box.top && spot[1] < free.bottom - box.top) continue;
      taken.push(spot);
      show2.add(place);
      tag.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      tag.style.width = `${wide.toFixed(0)}px`;
    }
    for (const [place, tag] of tags) {
      const hide = !show2.has(place);
      if (tag.hidden !== hide && !(hide && tag === document.activeElement && !space.jumping)) tag.hidden = hide;
    }
  };
  const makeRoom = () => {
    if (root.hasAttribute("data-start")) {
      const [wide, high] = [root.clientWidth, root.clientHeight];
      space.makeRoom(wide > high ? wide * -0.2 : 0, wide > high ? 0 : high * -0.14);
      return;
    }
    if (panel.hidden) {
      space.makeRoom(0, 0);
      return;
    }
    const [box, own] = [root.getBoundingClientRect(), panel.getBoundingClientRect()];
    const beside = own.width < box.width * 0.7;
    space.makeRoom(beside ? own.width / 2 : 0, beside ? 0 : own.height / 2);
  };
  const setOff = () => {
    if (!root.hasAttribute("data-start")) return;
    root.removeAttribute("data-start");
    makeRoom();
  };
  const close = () => {
    if (panel.contains(document.activeElement)) canvas.focus({ preventScroll: true });
    panel.hidden = true;
    shown = void 0;
    makeRoom();
  };
  const show = (place) => {
    shown = last = place;
    visited.add(stopName(STOPS.includes(place) ? place : STOPS.find(({ of }) => of !== void 0 && of === place.of) ?? place));
    const text = wordsFor(place);
    title.textContent = text.title;
    when.textContent = place.year ?? "";
    when.hidden = place.year === void 0;
    words.replaceChildren(text.body);
    const stones = historyOf(place);
    const world = space.world(place);
    if (world?.ring && stones.length > 0) {
      const heading = document.createElement("h3");
      heading.textContent = "Its ring is its history";
      const note = document.createElement("p");
      note.textContent = `${stones.length} stones, one for each entry in the timeline. The white ones are releases. Open one to light it.`;
      const parts = document.createElement("div");
      words.append(parts, heading, note, historyList(stones, (index) => {
        world.ring.light(index);
        space.wake();
      }));
      void pageParts(place).then((more) => {
        if (shown === place) parts.append(more);
      });
    }
    if (place.of !== void 0) {
      const { later, earlier } = neighbours(place);
      const row = document.createElement("div");
      row.className = "cockpit-line";
      if (earlier) row.append(button(`Earlier: ${earlier.year === "Launch" ? "" : `${earlier.year}, `}${earlier.name}`, "btn btn-ghost", () => go(earlier)));
      if (later) row.append(button(`Later: ${later.year === "Now" ? "now" : later.year}, ${later.name}`, "btn btn-ghost", () => go(later)));
      words.append(row);
    }
    panel.hidden = false;
    panel.scrollTop = 0;
    words.scrollTop = 0;
    makeRoom();
    if (asked) title.focus({ preventScroll: true });
    status.textContent = `Arrived at ${text.title}. ${visited.size} of ${STOPS.length} places seen.`;
    asked = false;
    remember();
    plan();
  };
  const next = button("", "btn btn-primary cockpit-next", () => go(nextStop(last)));
  const count = document.createElement("p");
  count.className = "cockpit-count";
  const plan = () => {
    next.innerHTML = `<span>${last === void 0 ? "First stop" : "Next stop"}</span> `;
    next.append(stopName(nextStop(last)));
    count.textContent = `${visited.size} of ${STOPS.length} seen`;
  };
  const plain = button("Read as a page", "btn btn-ghost", () => shut());
  foot.append(next, plain, count);
  const space = new Space({
    canvas,
    still: prefersReducedMotion,
    stones: (place) => place.look === "keyquorum" ? historyOf(place).map(({ kind }) => ({ release: kind === "release" })) : [],
    hearing: {
      seen: name,
      arrived: show,
      left: (place) => {
        if (shown === place) close();
      },
      slow: () => {
        hint.textContent = "This device draws the scene slowly. \u201CRead as a page\u201D has everything too.";
        hint.hidden = false;
      }
    }
  });
  await space.build(detail);
  function go(place) {
    asked = true;
    setOff();
    if (shown !== place) close();
    space.jump(place);
    if (!space.jumping && shown === void 0) show(place);
  }
  const toward = (event) => {
    const box = root.getBoundingClientRect();
    const own = panel.hidden ? void 0 : panel.getBoundingClientRect();
    const beside = own !== void 0 && own.width < box.width * 0.7;
    const wide = box.width - (beside ? own.width : 0);
    const high = box.height - (own !== void 0 && !beside ? own.height : 0);
    const half = Math.min(wide, high) / 2;
    const soft = (value) => {
      const part = Math.max(-1, Math.min(1, value));
      return Math.abs(part) < 0.07 ? 0 : part * (0.45 + 0.55 * Math.abs(part));
    };
    return [soft((event.clientX - box.left - wide / 2) / half), soft(-(event.clientY - box.top - high / 2) / half)];
  };
  let pointer;
  let pressed = { at: 0, x: 0, y: 0 };
  let holding = 0;
  let engine = false;
  const held = /* @__PURE__ */ new Set();
  const steerByKeys = () => {
    let [right, up] = [0, 0];
    for (const key of held) {
      const way = KEYS[key];
      if (way) [right, up] = [right + way[0], up + way[1]];
    }
    space.steer({ right: Math.max(-1, Math.min(1, right)), up: Math.max(-1, Math.min(1, up)), thrust: engine });
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointer !== void 0) return;
    if (space.jumping) {
      space.cutShort();
      return;
    }
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    pressed = { at: performance.now(), x: event.clientX, y: event.clientY };
    const [right, up] = toward(event);
    holding = window.setTimeout(() => {
      setOff();
      engine = false;
      space.steer({ right, up, thrust: true });
    }, TAP_MS);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer || performance.now() - pressed.at < TAP_MS) return;
    const [right, up] = toward(event);
    space.steer({ right, up, thrust: true });
  });
  const release = (event) => {
    if (event.pointerId !== pointer) return;
    window.clearTimeout(holding);
    pointer = void 0;
    space.steer({ right: 0, up: 0, thrust: false });
    const short = performance.now() - pressed.at < TAP_MS && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < TAP_PX;
    if (event.type !== "pointerup" || !short) return;
    const box = root.getBoundingClientRect();
    const hit = sights.find(({ x, y, radius }) => Math.hypot(event.clientX - box.left - x, event.clientY - box.top - y) < Math.max(26, radius * 1.15));
    if (hit && hit.place !== shown) go(hit.place);
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  const onKey = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog:modal")) return;
    const from = event.target instanceof Element ? event.target : null;
    if (event.key === "Escape" && !panel.hidden) {
      close();
      return;
    }
    if (from?.closest(".cockpit-panel, input, textarea, select, .site-header")) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (KEYS[key]) {
      event.preventDefault();
      if (space.jumping) return;
      setOff();
      held.add(key);
      steerByKeys();
    } else if ((key === " " || key === "Enter") && !from?.closest("button, a") && !event.repeat) {
      event.preventDefault();
      if (space.jumping) {
        space.cutShort();
        return;
      }
      setOff();
      engine = !engine;
      steerByKeys();
      status.textContent = engine ? "Engine on" : "Engine off";
    }
  };
  const onKeyUp = (event) => {
    if (held.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key)) steerByKeys();
  };
  const letGo = () => {
    held.clear();
    engine = false;
    space.steer({ right: 0, up: 0, thrust: false });
  };
  const onLink = (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || link.hasAttribute("download")) return;
    if (link.classList.contains("skip-link")) {
      event.preventDefault();
      shut();
      return;
    }
    if (!link.closest("[data-site-header], dialog")) return;
    const place = placeFor(link.href, window.location.href);
    if (!place) return;
    event.preventDefault();
    go(place);
  };
  function remember() {
    window.history.replaceState({ ...window.history.state, scene: last?.id ?? "" }, "");
  }
  const view = new ResizeObserver(() => {
    space.resize(root.clientWidth, root.clientHeight);
    makeRoom();
  });
  const onMotion = () => space.wake();
  const onHidden = () => document.hidden ? space.stop() : space.start();
  function shut() {
    space.stop();
    view.disconnect();
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", letGo);
    document.removeEventListener("click", onLink, true);
    document.removeEventListener("display-change", onMotion);
    document.removeEventListener("visibilitychange", onHidden);
    letGo();
    const { scene: _, ...rest } = window.history.state ?? {};
    window.history.replaceState(rest, "");
    leave(shown ?? void 0);
  }
  root.addEventListener("pointerdown", () => {
    hint.hidden = true;
  }, { capture: true });
  hint.textContent = window.matchMedia("(pointer: coarse)").matches ? "Hold anywhere to fly that way. Tap a name to jump there." : "Hold the mouse button to fly that way, or steer with the arrow keys and press Space for the engine. Click a name to jump there.";
  plan();
  return {
    root,
    open(at) {
      root.toggleAttribute("data-start", at === void 0);
      hint.hidden = at !== void 0;
      view.observe(root);
      window.addEventListener("keydown", onKey);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("blur", letGo);
      document.addEventListener("click", onLink, true);
      document.addEventListener("display-change", onMotion);
      document.addEventListener("visibilitychange", onHidden);
      space.resize(root.clientWidth, root.clientHeight);
      space.start();
      if (at) space.standAt(at);
      remember();
    }
  };
}
export {
  createCockpit
};
