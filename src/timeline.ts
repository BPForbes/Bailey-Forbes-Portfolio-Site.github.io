/**
 * The project timeline: a small rocket, five commits at a time.
 *
 * The commits are its stops. The rocket in the sky beside them flies to the one
 * that is open, on the same loop as the home page's rocket, and paging sends
 * the stops past it. The rocket is a drawing: `aria-current` says the same thing.
 *
 * This replaces a scroll-driven deck. That version derived which entry was open
 * from scroll position on a 24fps clock, which read well going slowly and badly
 * otherwise: scrubbing up and down reopened entries continuously, and because an
 * open entry is taller than a closed one, every change reflowed the rows below
 * it. Fast movement fed that back into itself as jitter.
 *
 * The fix is to stop deriving selection from scroll at all. The window holds
 * five entries, selection moves only when someone asks for it, and paging
 * replaces the contents of a fixed set of rows. Nothing about the page's height
 * depends on scroll position, so there is nothing left to oscillate.
 *
 * Three levels of detail, so the rail stays scannable while a single commit can
 * be read in full:
 *
 *   collapsed  date and title
 *   selected   + summary and chips              (one at a time)
 *   expanded   + the full card, rendered        (only when asked)
 *
 * Keyboard: up/down move the selection and page across the boundary, left/right
 * page directly, Home/End jump to either end, Enter toggles the card.
 */

import { prefersReducedMotion } from "./display.js";
import { createFlight, onFirstSight, ROCKET, thrust } from "./rocket.js";
import { icon, type IconName } from "./icons.js";
import { SLIDE, pictureOf, placesOf, settleRows, turnPage } from "./slide.js";

/** Entries visible at once. The sixth is what the pager is for. */
export const WINDOW_SIZE = 5;

export interface TimelineCard {
  date: string;
  /** Display date, already formatted. */
  dateLabel: string;
  kind: string;
  title: string;
  /** One-line summary for the collapsed row. May contain inline Markdown. */
  detail: string;
  /**
   * Plain text for the collapsed row when `detail` is longer than a line, for
   * example a list. Falls back to `detail` with its Markdown stripped.
   */
  summary?: string;
  /**
   * Key into data/commit-bodies.json, which the expanded card fetches on
   * demand. Absent for curated entries and bodyless sources, where `detail`
   * stands in.
   */
  identity?: string;
  href?: string;
  /** Rows shown in the expanded card, in order. */
  facts: ReadonlyArray<readonly [string, string]>;
}

/**
 * Full commit bodies, fetched once and shared by every card on the page.
 *
 * Kept out of the page bundle on purpose: the bodies run to about 100 KB across
 * the history, and only an expanded card ever reads one. Memoised as a promise
 * so five rapid expands make one request, and cached by the browser like any
 * other static file.
 */
const BODIES_URL = "/data/commit-bodies.json";
let bodiesRequest: Promise<Record<string, string>> | undefined;

function commitBodies(): Promise<Record<string, string>> {
  if (bodiesRequest === undefined) {
    bodiesRequest = fetch(BODIES_URL)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: unknown) => {
        if (typeof data !== "object" || data === null) {
          return {};
        }
        const bodies = (data as { bodies?: unknown }).bodies;
        return typeof bodies === "object" && bodies !== null
          ? (bodies as Record<string, string>)
          : {};
      })
      .catch(() => ({}));
  }
  return bodiesRequest;
}

/**
 * Strip inline Markdown for the collapsed row's one line.
 *
 * Deliberately not the real renderer: that lives behind a dynamic import and
 * pulls in React and KaTeX, which would defeat the point of loading them only
 * when a card is expanded. This handles what a summary actually contains —
 * emphasis, code spans and links — and nothing else.
 */
function plainSummary(markdown: string): string {
  return markdown
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|~~)(.*?)\1/g, "$2")
    .replace(/(^|[\s([{])\*(\S[^*]*?)\*/g, "$1$2")
    // Paragraph breaks survive as one blank line; every other run of
    // whitespace still collapses to a single space.
    .split(/\n[^\S\n]*\n\s*/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter((paragraph) => paragraph !== "")
    .join("\n\n");
}

/** What an entry's link opens, going by its address. */
export function linkLabel(href: string): string {
  if (/\/commit\/[0-9a-f]+$/i.test(href)) return "View the commit";
  if (/\/pull\/\d+$/.test(href)) return "View the pull request";
  return "View on GitHub";
}

/** Whether opening an entry shows more than its row already says. */
export function hasMore(card: Pick<TimelineCard, "identity" | "summary">): boolean {
  return card.identity !== undefined || card.summary !== undefined;
}

interface Row {
  item: HTMLElement;
  button: HTMLButtonElement;
  detail: HTMLElement;
  summary: HTMLElement;
  card: HTMLElement;
  expand: HTMLButtonElement;
  dateEl: HTMLTimeElement;
  titleEl: HTMLElement;
  stepEl: HTMLElement;
  markEl: HTMLElement;
  linkEl: HTMLAnchorElement;
}

function chip(label: string, iconName?: IconName): HTMLElement {
  const el = document.createElement("span");
  el.className = "chip";
  if (iconName !== undefined) {
    el.innerHTML = icon(iconName);
  }
  el.append(label);
  return el;
}

/**
 * Build the fixed set of rows once, then rebind them as the window moves.
 *
 * Rebinding rather than re-creating keeps focus where it is when paging with
 * the keyboard — re-rendering the list would drop focus to the body on every
 * page, which makes the whole thing unusable without a mouse.
 */
export function mountTimelineWindow(
  mount: HTMLElement,
  cards: readonly TimelineCard[],
  options: { hideProjectChip?: boolean } = {},
): void {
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

  // Ids are per-mount: a page can hold more than one timeline, and duplicate
  // ids would point every control at the first card on the page.
  const mountKey = mount.getAttribute("data-timeline-id") ?? mount.getAttribute("data-project") ?? "all";
  const mountId = `tl-${mountKey.replace(/[^a-z0-9-]/gi, "")}`;

  const rows: Row[] = [];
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

    // The card sits outside the button: it holds a link and its own control,
    // and interactive elements cannot be nested inside a button.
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
      item, button, detail, summary, card, expand,
      dateEl, titleEl, stepEl, markEl, linkEl,
    });
  }

  // --- pager ---------------------------------------------------------------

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
  // Announced on change so a screen reader hears the window move; the rows
  // themselves are not a live region, which would be far too chatty.
  status.setAttribute("aria-live", "polite");

  pager.append(newer, status, older);
  // Nothing to page through: the whole history is already on the screen.
  pager.hidden = lastStart === 0;

  mount.replaceChildren(graph, pager);

  // --- state ---------------------------------------------------------------

  let start = 0;
  let selected = 0;
  let expandedIndex = -1;

  // --- motion --------------------------------------------------------------

  const items = rows.map((row) => row.item);
  const flight = createFlight({
    draw(at, speed) {
      sky.style.setProperty("--at", `${at.toFixed(2)}px`);
      sky.style.setProperty("--thrust", thrust(speed).toFixed(3));
    },
    moving: (yes) => sky.toggleAttribute("data-moving", yes),
  });
  /** Where a row's mark is. By way of the row, because a row on its way to a new place counts as there. */
  const markOf = (row: Row | undefined): number => (row ? row.item.offsetTop + row.markEl.offsetTop : 0);
  /** Where the rocket stops: level with the mark of the open row, or, before its first flight, of the last one. */
  const goal = (): number => markOf(rows[waiting ? size - 1 : selected - start]);
  /** The part of the rail that holds this list: the list itself, or the build panel around it. */
  const rail = mount.closest<HTMLElement>(".project-rail > *");
  /** Beside the write-up it is sticky, and scrolling would not move it. */
  const holds = (): boolean => rail === null || getComputedStyle(rail).position !== "sticky";
  /**
   * The stylesheet keeps the foot of a tall rail in the window, or the head of
   * an entry that is opened in full. For that it has to know where they are.
   */
  function measureRail(): void {
    if (rail === null) return;
    rail.style.setProperty("--rail", `${rail.offsetHeight}px`);
    const opened = rows[expandedIndex - start]?.item;
    if (opened === undefined) {
      rail.style.removeProperty("--opened");
      return;
    }
    let top = 0;
    for (let el: Element | null = opened; el instanceof HTMLElement && el !== rail; el = el.offsetParent) top += el.offsetTop;
    rail.style.setProperty("--opened", `${top}px`);
  }
  function fitRail(): void {
    if (rail === null) return;
    const from = rail.getBoundingClientRect().top;
    measureRail();
    const moved = from - rail.getBoundingClientRect().top;
    if (Math.abs(moved) < 0.5 || prefersReducedMotion()) return;
    rail.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], SLIDE);
  }
  let places = placesOf(items, list);
  let width = 0;
  /** Until it is first seen, the rocket waits at the lowest row, to come up from there. */
  let waiting = false;

  /**
   * After any change: rows slide to their new places and the rocket flies to the
   * open one. `opened` is the part that just appeared, `closed` the row that was
   * open and how it looked. The same function runs when a card grows because its
   * text has arrived.
   */
  function settle(opened: HTMLElement | null = null, closed?: { was: number; picture: HTMLElement }): void {
    const before = places;
    places = placesOf(items, list);
    if (list.offsetWidth !== width) {
      // A new width, or the first time the list is shown: nothing travelled.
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

  /** The open entry before a change, for settle(). */
  function openEntry(): { was: number; picture: HTMLElement } | undefined {
    const was = selected - start;
    const row = items[was];
    return row && !prefersReducedMotion() ? { was, picture: pictureOf(row) } : undefined;
  }

  /** After paging: the stops come in from the way you are going. */
  function pass(direction: number): void {
    const before = places;
    places = placesOf(items, list);
    fitRail();
    turnPage(items, list, before, direction, holds());
    flight.to(goal());
  }

  function render(): void {
    rows.forEach((row, offset) => {
      const index = start + offset;
      const card = cards[index];
      if (card === undefined) {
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
      // Only the selected row is a tab stop, so tabbing past the timeline takes
      // one press rather than five.
      row.button.tabIndex = isSelected ? 0 : -1;

      const isExpanded = index === expandedIndex;

      // The card carries the same text, rendered. Showing both put the summary
      // directly above a fuller copy of itself.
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

      if (isSelected && card.href !== undefined) {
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
    status.textContent = `${first}–${last} of ${cards.length}`;
    newer.disabled = start === 0;
    older.disabled = start >= lastStart;
  }

  /** Move the selection, paging the window when it would leave the view. */
  function select(next: number, focusRow = false): void {
    const clamped = Math.min(cards.length - 1, Math.max(0, next));
    const from = start;
    const closed = openEntry();
    waiting = false;
    if (clamped !== selected) {
      // Collapsing on move is what keeps the rail a rail: two open cards would
      // put the fifth entry off-screen, which is what the window is avoiding.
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

  function page(delta: number): void {
    const next = Math.min(lastStart, Math.max(0, start + delta * size));
    if (next === start) {
      return;
    }
    start = next;
    // Keep the selection inside the window rather than dragging it along, so
    // paging is a way to look around without losing your place entirely.
    selected = Math.min(cards.length - 1, Math.max(start, Math.min(selected, start + size - 1)));
    expandedIndex = -1;
    waiting = false;
    const pressed = document.activeElement;
    render();
    pass(delta);
    // The last page turns its button off. The other one takes the focus.
    if (pressed === older && older.disabled) newer.focus();
    else if (pressed === newer && newer.disabled) older.focus();
  }

  function toggleExpanded(index: number): void {
    const card = cards[index];
    if (card === undefined || !hasMore(card)) return;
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

  graph.addEventListener("keydown", (event: KeyboardEvent) => {
    // Inside an expanded card the arrows belong to the card: it is a scrollable
    // region, and stealing them would leave a long body unreadable by keyboard.
    if (event.target instanceof Element && event.target.closest(".tl-rocketd") !== null) {
      return;
    }
    const handled = (): void => {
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

  const onMotionChange = (): void => {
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

/**
 * Fill an expanded card: the body rendered, then the facts, then the chip.
 *
 * The renderer arrives through a dynamic `import()`, so React, react-markdown
 * and KaTeX are fetched the first time anyone expands a card and never for a
 * visitor who does not. Until it lands the card shows the summary it already
 * has, so there is no empty box and no layout jump into nothing. React clears
 * that away itself, in the same frame it first draws the full text: taking it
 * out here would leave the box empty for a few frames.
 */
async function fillCard(row: Row, card: TimelineCard, hideProjectChip: boolean): Promise<void> {
  const body = document.createElement("div");
  body.className = "tl-rocketd-body rt";
  // Bounded and scrollable: bodies run to thousands of words, and a card that
  // pushed the next four commits off the screen would undo the window.
  body.tabIndex = 0;
  body.setAttribute("role", "region");
  body.setAttribute("aria-label", `${card.title}, full details`);

  // Shown immediately, replaced once the renderer resolves.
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
    // Both in flight at once: the renderer chunk and the bodies file do not
    // depend on each other.
    const [{ renderCommitBody }, bodies] = await Promise.all([
      import("./commitBody.js"),
      card.identity === undefined
        ? Promise.resolve<Record<string, string>>({})
        : commitBodies(),
    ]);
    // The card may have been collapsed or paged away while those loaded.
    if (row.card.hidden || !row.card.contains(body)) {
      return;
    }
    const markdown = (card.identity === undefined ? undefined : bodies[card.identity])
      ?? card.detail;
    renderCommitBody(body, markdown);
  } catch (error) {
    // Offline, or the chunk failed to load. The summary already on screen is
    // the honest fallback; say why rather than leaving it looking truncated.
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

/**
 * The "more below" fade at the foot of a card whose body overflows.
 *
 * No buttons: the body itself scrolls — by wheel, touch, or the keyboard, since
 * it is focusable and `overflow-y: auto` already makes it a native scroll
 * region. This only toggles the bottom fade that hints there is more to read,
 * and only once there genuinely is one — a fade under a three-line commit
 * message would be a decoration with nothing behind it.
 *
 * Driven by a ResizeObserver rather than measured once: React commits
 * asynchronously, so anything that measures right after `render()` sees an
 * empty box and concludes there is nothing to scroll. The observer also covers
 * what a one-shot measurement would miss — a reflow at a new viewport width,
 * and KaTeX or a webfont landing late and changing the height.
 */
export function attachScrollFade(scroller: HTMLElement, body: HTMLElement): void {
  const update = (): void => {
    const max = body.scrollHeight - body.clientHeight;
    scroller.dataset.more = String(max > 4 && body.scrollTop < max - 1);
  };

  body.addEventListener("scroll", update, { passive: true });

  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(update);
    observer.observe(body);
    // The body grows as React fills it, so watch the content too, not just the
    // box — a box with a fixed max-height never changes size on its own.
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
