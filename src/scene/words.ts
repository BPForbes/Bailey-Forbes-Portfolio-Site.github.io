import { formatDate } from "../dates.js";
import { timelineEvents } from "../projectMetadata.js";
import type { TimelineEvent } from "../types.js";
import type { Place } from "./places.js";

/**
 * What a visitor reads at a place. Nothing is written here: every word is copied
 * from the plain page, where it is there without the scene too.
 */
export interface Words {
  readonly title: string;
  readonly body: DocumentFragment;
}

/** What is drawn, or only works where it stands, stays behind. */
const LEFT_BEHIND = "noscript, script, template, .object, .project-picture, .panel-world, .deck-nav, [data-copy-email], [data-copy-status]";

function copy(source: Element): Element {
  const twin = source.cloneNode(true) as Element;
  for (const one of Array.from(twin.querySelectorAll(LEFT_BEHIND))) one.remove();
  for (const one of [twin, ...Array.from(twin.querySelectorAll("*"))]) {
    // Two elements may not share an id, and nothing here is hidden or driven by script.
    for (const { name } of Array.from(one.attributes)) {
      if (name === "id" || name === "hidden" || name === "style" || name.startsWith("data-") || name.startsWith("aria-")) one.removeAttribute(name);
    }
  }
  return twin;
}

const take = (into: DocumentFragment, ...sources: (Element | null | undefined)[]): void => {
  for (const source of sources) if (source) into.append(copy(source));
};

/** A copy's own heading becomes the title of the panel, not a second one in it. */
function withoutTitle(source: Element): readonly [string | undefined, Element] {
  const twin = copy(source);
  const heading = twin.querySelector("h1, h2, h3");
  const title = heading?.textContent?.trim();
  heading?.remove();
  return [title, twin];
}

function element(tag: string, text: string, className = ""): HTMLElement {
  const made = document.createElement(tag);
  made.textContent = text;
  if (className !== "") made.className = className;
  return made;
}

export function wordsFor(place: Place): Words {
  const body = document.createDocumentFragment();
  const source = document.getElementById(place.from);
  if (!source) return { title: place.name, body };
  const heading = source.querySelector("h1, h2")?.textContent?.trim();

  if (place.look === "earth") {
    take(body, ...Array.from(source.querySelectorAll(".opening-line, .opening-role")));
    take(body, source.querySelector("a[download]"));
    return { title: heading ?? place.name, body };
  }
  if (place.look === "station") {
    for (const kind of Array.from(source.querySelectorAll(".skill"))) {
      const [title, twin] = withoutTitle(kind);
      body.append(element("h3", title ?? ""), ...Array.from(twin.childNodes));
    }
    return { title: heading ?? place.name, body };
  }
  if (place.look === "moon") {
    take(body, ...Array.from(source.querySelectorAll(".about-copy > p")));
    for (const deck of Array.from(source.querySelectorAll(".deck"))) {
      take(body, deck.querySelector("h3"), deck.querySelector(".deck-head > p"));
      const list = document.createElement("dl");
      for (const card of Array.from(deck.querySelectorAll(".note-card"))) {
        list.append(element("dt", card.querySelector("h4")?.textContent ?? ""), element("dd", card.querySelector(".note-card-note")?.textContent?.replace(/\s+/g, " ").trim() ?? ""));
      }
      body.append(list);
    }
    return { title: heading ?? place.name, body };
  }
  if (place.look === "relay") {
    take(body, source.querySelector(".section-head > p"), source.querySelector(".contact-list"));
    return { title: heading ?? place.name, body };
  }
  const [title, twin] = withoutTitle(source);
  body.append(...Array.from(twin.childNodes));
  return { title: title ?? place.name, body };
}

/** The history of a project, oldest first: the stones of its ring. */
export function historyOf(place: Place): readonly TimelineEvent[] {
  return timelineEvents()
    .filter(({ project }) => project === place.id)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** That history as a list, newest first. Opening an entry lights its stone. */
export function historyList(events: readonly TimelineEvent[], light: (index: number | undefined) => void): HTMLElement {
  const list = document.createElement("div");
  list.className = "ring-list";
  events
    .map((event, index) => ({ event, index }))
    .reverse()
    .forEach(({ event, index }) => {
      const entry = document.createElement("details");
      entry.name = "ring";
      const summary = document.createElement("summary");
      const date = document.createElement("time");
      date.dateTime = event.date;
      date.textContent = formatDate(event.date);
      summary.append(date, element("span", event.title));
      entry.append(summary, element("p", event.detail.replace(/[*`#]/g, "").split(/\n\s*\n/)[0]?.slice(0, 420) ?? ""));
      if (event.href !== undefined) {
        const link = element("a", event.href.includes("/pull/") ? "Pull request on GitHub" : "Commit on GitHub") as HTMLAnchorElement;
        link.href = event.href;
        entry.append(link);
      }
      entry.addEventListener("toggle", () => {
        if (entry.open) light(index);
        else if (!list.querySelector("details[open]")) light(undefined);
      });
      list.append(entry);
    });
  return list;
}

/** What a project's own page marks as worth reading out here (`data-scene`). */
export async function pageParts(place: Place): Promise<DocumentFragment> {
  const parts = document.createDocumentFragment();
  try {
    const answer = await fetch(`/projects/${place.id}/`);
    if (!answer.ok) return parts;
    const page = new DOMParser().parseFromString(await answer.text(), "text/html");
    for (const part of Array.from(page.querySelectorAll("[data-scene]"))) {
      const twin = copy(part);
      for (const heading of Array.from(twin.querySelectorAll("h2"))) heading.replaceWith(element("h3", heading.textContent?.trim() ?? ""));
      parts.append(...Array.from(twin.childNodes));
    }
  } catch {
    // Offline: what is on this page is there, and the button to the whole page as well.
  }
  return parts;
}
