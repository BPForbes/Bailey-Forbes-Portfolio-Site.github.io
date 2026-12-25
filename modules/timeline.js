import { prefersReducedMotion } from "./display.js";
import { createFlight, onFirstSight, ROCKET, thrust } from "./rocket.js";
import { icon } from "./icons.js";
import { SLIDE, pictureOf, placesOf, settleRows, turnPage } from "./slide.js";
const WINDOW_SIZE = 5;
const BODIES_URL = "/data/commit-bodies.json";
let bodiesRequest;
function commitBodies() {
  if (bodiesRequest === void 0) {
    bodiesRequest = fetch(BODIES_URL).then((response) => response.ok ? response.json() : Promise.reject(new Error(String(response.status)))).then((data) => {
      if (typeof data !== "object" || data === null) {
        return {};
      }
      const bodies = data.bodies;
      return typeof bodies === "object" && bodies !== null ? bodies : {};
    }).catch(() => ({}));
  }
  return bodiesRequest;
}
function plainSummary(markdown) {
  return markdown.replace(/`([^`]*)`/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/(\*\*|~~)(.*?)\1/g, "$2").replace(/(^|[\s([{])\*(\S[^*]*?)\*/g, "$1$2").split(/\n[^\S\n]*\n\s*/).map((paragraph) => paragraph.replace(/\s+/g, " ").trim()).filter((paragraph) => paragraph !== "").join("\n\n");
}
function linkLabel(href) {
  if (/\/commit\/[0-9a-f]+$/i.test(href)) return "View the commit";
  if (/\/pull\/\d+$/.test(href)) return "View the pull request";
  return "View on GitHub";
}
function hasMore(card) {
  return card.identity !== void 0 || card.summary !== void 0;
}
function chip(label, iconName) {
  const el = document.createElement("span");
  el.className = "chip";
  if (iconName !== void 0) {
    el.innerHTML = icon(iconName);
  }
  el.append(label);
  return el;
}
function mountTimelineWindow(mount, cards, options = {}) {
  if (cards.length === 0) {
    return;
  }
  const size = Math.min(WINDOW_SIZE, cards.length);
  const lastStart = Math.max(0, cards.length - size);
  const graph = document.createElement("div");
  graph.className = "tl-graph";
  const sky = document.createElement("div");
  sky.className = "tl-sky";
  sky.setAttribute("aria-hidden", "true");
  const rocket = document.createElement("div");
  rocket.className = "tl-rocket";
  rocket.innerHTML = ROCKET;
  sky.appendChild(rocket);
  const list = document.createElement("ol");
  list.className = "tl-list";
  graph.append(sky, list);
  const mountKey = mount.getAttribute("data-timeline-id") ?? mount.getAttribute("data-project") ?? "all";
  const mountId = `tl-${mountKey.replace(/[^a-z0-9-]/gi, "")}`;
  const rows = [];
  for (let offset = 0; offset < size; offset += 1) {
    const item = document.createElement("li");
    item.className = "tl-item";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tl-node";
    const markEl = document.createElement("span");
    markEl.className = "tl-mark";
    markEl.setAttribute("aria-hidden", "true");
    const head = document.createElement("span");
    head.className = "tl-head";
    const dateEl = document.createElement("time");
    dateEl.className = "tl-date";
    const titleEl = document.createElement("span");
    titleEl.className = "tl-title";
    const stepEl = document.createElement("span");
    stepEl.className = "tl-step";
    head.append(dateEl, titleEl, stepEl);
    const detail = document.createElement("span");
    detail.className = "tl-detail";
    const summary = document.createElement("span");
    summary.className = "tl-summary";
    detail.appendChild(summary);
    button.append(markEl, head, detail);
    item.appendChild(button);
    const card = document.createElement("div");
    card.className = "tl-rocketd";
    card.id = `${mountId}-card-${offset}`;
    card.hidden = true;
    const actions = document.createElement("div");
    actions.className = "tl-actions";
    const expand = document.createElement("button");
    expand.type = "button";
    expand.className = "chip tl-expand";
    expand.setAttribute("aria-expanded", "false");
    expand.setAttribute("aria-controls", card.id);
    const linkEl = document.createElement("a");
    linkEl.className = "chip tl-open";
    linkEl.rel = "noopener";
    actions.append(expand);
    item.append(actions, card);
    list.appendChild(item);
    rows.push({
      item,
      button,
      detail,
      summary,
      card,
      expand,
      dateEl,
      titleEl,
      stepEl,
      markEl,
      linkEl
    });
  }
  const pager = document.createElement("div");
  pager.className = "tl-pager";
  const older = document.createElement("button");
  older.type = "button";
  older.className = "btn btn-ghost tl-page";
  older.innerHTML = icon("arrow-right");
  older.append("Older");
  const newer = document.createElement("button");
  newer.type = "button";
  newer.className = "btn btn-ghost tl-page";
  newer.innerHTML = icon("arrow-left");
  newer.append("Newer");
  const status = document.createElement("p");
  status.className = "tl-range";
  status.setAttribute("aria-live", "polite");
  pager.append(newer, status, older);
  pager.hidden = lastStart === 0;
  mount.replaceChildren(graph, pager);
  let start = 0;
  let selected = 0;
  let expandedIndex = -1;
  const items = rows.map((row) => row.item);
  const flight = createFlight({
    draw(at, speed) {
      sky.style.setProperty("--at", `${at.toFixed(2)}px`);
      sky.style.setProperty("--thrust", thrust(speed).toFixed(3));
    },
    moving: (yes) => sky.toggleAttribute("data-moving", yes)
  });
  const markOf = (row) => row ? row.item.offsetTop + row.markEl.offsetTop : 0;
  const goal = () => markOf(rows[waiting ? size - 1 : selected - start]);
  const rail = mount.closest(".project-rail > *");
  const holds = () => rail === null || getComputedStyle(rail).position !== "sticky";
  function measureRail() {
    if (rail === null) return;
    rail.style.setProperty("--rail", `${rail.offsetHeight}px`);
    const opened = rows[expandedIndex - start]?.item;
    if (opened === void 0) {
      rail.style.removeProperty("--opened");
      return;
    }
    let top = 0;
    for (let el = opened; el instanceof HTMLElement && el !== rail; el = el.offsetParent) top += el.offsetTop;
    rail.style.setProperty("--opened", `${top}px`);
  }
  function fitRail() {
    if (rail === null) return;
    const from = rail.getBoundingClientRect().top;
    measureRail();
    const moved = from - rail.getBoundingClientRect().top;
    if (Math.abs(moved) < 0.5 || prefersReducedMotion()) return;
    rail.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], SLIDE);
  }
  let places = placesOf(items, list);
  let width = 0;
  let waiting = false;
  function settle(opened = null, closed) {
    const before = places;
    places = placesOf(items, list);
    if (list.offsetWidth !== width) {
      width = list.offsetWidth;
      measureRail();
      flight.put(goal());
      return;
    }
    fitRail();
    settleRows({ rows: items, box: list, before, chosen: selected - start, ...closed, sky, hold: holds() });
    if (!prefersReducedMotion()) opened?.animate([{ opacity: 0 }, { opacity: 1 }], SLIDE);
    flight.to(goal());
  }
  function openEntry() {
    const was = selected - start;
    const row = items[was];
    return row && !prefersReducedMotion() ? { was, picture: pictureOf(row) } : void 0;
  }
  function pass(direction) {
    const before = places;
    places = placesOf(items, list);
    fitRail();
    turnPage(items, list, before, direction, holds());
    flight.to(goal());
  }
  function render() {
    rows.forEach((row, offset) => {
      const index = start + offset;
      const card = cards[index];
      if (card === void 0) {
        row.item.hidden = true;
        return;
      }
      row.item.hidden = false;
      row.item.dataset.kind = card.kind;
      row.dateEl.dateTime = card.date;
      row.dateEl.textContent = card.dateLabel;
      row.titleEl.textContent = plainSummary(card.title);
      row.stepEl.textContent = `${index + 1} / ${cards.length}`;
      const isSelected = index === selected;
      row.item.dataset.current = String(isSelected);
      if (isSelected) {
        row.button.setAttribute("aria-current", "true");
      } else {
        row.button.removeAttribute("aria-current");
      }
      row.button.tabIndex = isSelected ? 0 : -1;
      const isExpanded = index === expandedIndex;
      row.detail.hidden = !isSelected || isExpanded;
      if (isSelected && !isExpanded) {
        row.summary.textContent = card.summary ?? plainSummary(card.detail);
      }
      row.card.hidden = !isExpanded;
      row.expand.hidden = !isSelected || !hasMore(card);
      row.expand.setAttribute("aria-expanded", String(isExpanded));
      row.expand.replaceChildren();
      row.expand.innerHTML = icon(isExpanded ? "compress" : "expand");
      row.expand.append(isExpanded ? "Hide details" : "Show details");
      if (isSelected && card.href !== void 0) {
        row.linkEl.href = card.href;
        row.linkEl.innerHTML = icon("arrow-up-right-from-square");
        row.linkEl.append(linkLabel(card.href));
        if (!row.linkEl.isConnected) row.expand.after(row.linkEl);
      } else {
        row.linkEl.remove();
      }
      if (isExpanded) {
        void fillCard(row, card, options.hideProjectChip === true);
      }
    });
    const first = start + 1;
    const last = Math.min(start + size, cards.length);
    status.textContent = `${first}\u2013${last} of ${cards.length}`;
    newer.disabled = start === 0;
    older.disabled = start >= lastStart;
  }
  function select(next, focusRow = false) {
    const clamped = Math.min(cards.length - 1, Math.max(0, next));
    const from = start;
    const closed = openEntry();
    waiting = false;
    if (clamped !== selected) {
      expandedIndex = -1;
    }
    selected = clamped;
    if (selected < start) {
      start = selected;
    } else if (selected >= start + size) {
      start = Math.min(lastStart, selected - size + 1);
    }
    render();
    if (start === from) {
      settle(rows[selected - start]?.detail, closed);
    } else {
      pass(Math.sign(start - from));
    }
    if (focusRow) {
      rows[selected - start]?.button.focus();
    }
  }
  function page(delta) {
    const next = Math.min(lastStart, Math.max(0, start + delta * size));
    if (next === start) {
      return;
    }
    start = next;
    selected = Math.min(cards.length - 1, Math.max(start, Math.min(selected, start + size - 1)));
    expandedIndex = -1;
    waiting = false;
    const pressed = document.activeElement;
    render();
    pass(delta);
    if (pressed === older && older.disabled) newer.focus();
    else if (pressed === newer && newer.disabled) older.focus();
  }
  function toggleExpanded(index) {
    const card = cards[index];
    if (card === void 0 || !hasMore(card)) return;
    const closed = openEntry();
    expandedIndex = expandedIndex === index ? -1 : index;
    waiting = false;
    render();
    const row = rows[index - start];
    settle(expandedIndex === index ? row?.card : row?.detail, closed);
  }
  rows.forEach((row, offset) => {
    row.button.addEventListener("click", () => {
      const index = start + offset;
      if (index === selected) {
        toggleExpanded(index);
      } else {
        select(index);
      }
    });
    row.expand.addEventListener("click", () => {
      toggleExpanded(start + offset);
    });
  });
  newer.addEventListener("click", () => {
    page(-1);
  });
  older.addEventListener("click", () => {
    page(1);
  });
  graph.addEventListener("keydown", (event) => {
    if (event.target instanceof Element && event.target.closest(".tl-rocketd") !== null) {
      return;
    }
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    switch (event.key) {
      case "ArrowDown":
        handled();
        select(selected + 1, true);
        break;
      case "ArrowUp":
        handled();
        select(selected - 1, true);
        break;
      case "ArrowRight":
      case "PageDown":
        handled();
        page(1);
        break;
      case "ArrowLeft":
      case "PageUp":
        handled();
        page(-1);
        break;
      case "Home":
        handled();
        select(0, true);
        break;
      case "End":
        handled();
        select(cards.length - 1, true);
        break;
      case "Enter":
      case " ":
        if (event.target === rows[selected - start]?.button) {
          handled();
          toggleExpanded(selected);
        }
        break;
      default:
        break;
    }
  });
  render();
  const onMotionChange = () => {
    if (!prefersReducedMotion()) return;
    waiting = false;
    flight.put(goal());
  };
  document.addEventListener("display-change", onMotionChange);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", onMotionChange);
  waiting = onFirstSight(sky, () => {
    if (!waiting) return;
    waiting = false;
    flight.to(goal(), 250);
  });
  new ResizeObserver(() => settle()).observe(list);
}
async function fillCard(row, card, hideProjectChip) {
  const body = document.createElement("div");
  body.className = "tl-rocketd-body rt";
  body.tabIndex = 0;
  body.setAttribute("role", "region");
  body.setAttribute("aria-label", `${card.title}, full details`);
  const placeholder = document.createElement("p");
  placeholder.className = "tl-rocketd-loading";
  placeholder.textContent = card.summary ?? plainSummary(card.detail);
  body.appendChild(placeholder);
  const scroller = document.createElement("div");
  scroller.className = "tl-rocketd-scroll";
  scroller.appendChild(body);
  const facts = card.facts.filter(([label]) => !(hideProjectChip && label === "Project"));
  const fragment = document.createDocumentFragment();
  fragment.appendChild(scroller);
  if (facts.length > 0) {
    const table = document.createElement("dl");
    table.className = "tl-facts";
    for (const [label, value] of facts) {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value;
      table.append(term, description);
    }
    fragment.appendChild(table);
  }
  const chips = document.createElement("div");
  chips.className = "tl-rocketd-chips";
  chips.appendChild(chip(card.kind === "prerelease" ? "in development" : card.kind, card.kind === "release" ? "tag" : "code-branch"));
  fragment.appendChild(chips);
  row.card.replaceChildren(fragment);
  try {
    const [{ renderCommitBody }, bodies] = await Promise.all([
      import("./commitBody.js"),
      card.identity === void 0 ? Promise.resolve({}) : commitBodies()
    ]);
    if (row.card.hidden || !row.card.contains(body)) {
      return;
    }
    const markdown = (card.identity === void 0 ? void 0 : bodies[card.identity]) ?? card.detail;
    renderCommitBody(body, markdown);
  } catch (error) {
    console.warn("Commit body renderer failed to load", error);
    placeholder.classList.add("tl-rocketd-degraded");
    const note = document.createElement("p");
    note.className = "tl-rocketd-degraded-note";
    note.textContent = "Full details could not be loaded. You can read them on GitHub.";
    body.appendChild(note);
    return;
  }
  attachScrollFade(scroller, body);
}
function attachScrollFade(scroller, body) {
  const update = () => {
    const max = body.scrollHeight - body.clientHeight;
    scroller.dataset.more = String(max > 4 && body.scrollTop < max - 1);
  };
  body.addEventListener("scroll", update, { passive: true });
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(update);
    observer.observe(body);
    for (const child of Array.from(body.children)) {
      observer.observe(child);
    }
    const mutations = new MutationObserver(() => {
      for (const child of Array.from(body.children)) {
        observer.observe(child);
      }
      update();
    });
    mutations.observe(body, { childList: true, subtree: true });
  }
  update();
}
export {
  WINDOW_SIZE,
  attachScrollFade,
  hasMore,
  linkLabel,
  mountTimelineWindow
};
