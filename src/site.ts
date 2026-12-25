import { PORTFOLIO } from "./data.js";
import {
  commitCountFor,
  languagesFor,
  mergedPullRequestsFor,
  metadataSyncedAt,
  namedReleasesFor,
  timelineEvents,
  versionFor,
} from "./projectMetadata.js";
import { holdPart } from "./address.js";
import { publishedAt } from "./buildInfo.js";
import { mountDecks } from "./deck.js";
import { mountDisplayControl } from "./display.js";
import { createSheet } from "./sheet.js";
import { mountRocket } from "./rocket.js";
import { mountNavMarker } from "./nav-marker.js";
import { mountPickers } from "./picker.js";
import { mountContactDetails } from "./contact-details.js";
import { formatDate } from "./dates.js";
import { mountScrollers } from "./scrollers.js";
import { mountCarriedFilter, mountTopicFilters } from "./topics.js";
import { mountTopicCarry } from "./topics-carry.js";
import { mountBuildSwitches } from "./buildSwitch.js";
import { mountGuestWindows } from "./guestWindow.js";
import { renderLanguageChart } from "./languageChart.js";
import { whenNear } from "./near.js";
import { mountNamedReleases } from "./releases.js";
import { mountTimelineWindow, type TimelineCard } from "./timeline.js";
import { developmentFor, type DevelopmentLine } from "./development.js";
import type { NamedRelease, ProjectId } from "./types.js";

const partIsHeld = holdPart();

/*
 * The header and footer are in every page's HTML (tools/page-shell.mjs), so they
 * are there at first paint and with scripting off. Script adds only what it
 * alone can know: the Display panel, and the two dates of this build.
 */
const displayToggle = document.querySelector<HTMLButtonElement>("[data-site-header] .display-toggle");
if (displayToggle) {
  mountDisplayControl(displayToggle);
}

const footer = document.querySelector<HTMLElement>("[data-site-footer]");
if (footer) {
  // `published` is the commit the deploy shipped. It is never typed into the
  // copy, so it cannot go stale while the page keeps claiming it.
  const published = publishedAt();
  const year = footer.querySelector<HTMLElement>("[data-site-year]");
  if (year) year.textContent = (published ?? metadataSyncedAt()).slice(0, 4);
  const line = footer.querySelector<HTMLElement>("[data-site-published]");
  const time = line?.querySelector("time");
  if (line && time && published !== undefined) {
    time.dateTime = published;
    time.textContent = formatDate(published.slice(0, 10));
    line.hidden = false;
  }
}

// Before the nav sheet clones the links, so the copies carry the query too.
mountTopicCarry();

const toggle = document.querySelector<HTMLButtonElement>(".nav-toggle");
const links = document.querySelector<HTMLElement>(".nav-links");
if (toggle && links) {
  /*
   * The compact menu is a bottom sheet (src/sheet.ts), built from the same
   * links the wide layout shows inline. The inline list stays in the page and
   * is simply not displayed below 56rem; the sheet's copy is only in the DOM
   * as a closed dialog until it is opened, so the page has one visible nav.
   */
  const sheet = createSheet({ id: "nav-sheet", title: "Menu" });
  const list = document.createElement("ul");
  list.className = "sheet-nav";
  links.querySelectorAll<HTMLAnchorElement>("a").forEach((source) => {
    const item = document.createElement("li");
    const copy = source.cloneNode(true) as HTMLAnchorElement;
    item.appendChild(copy);
    list.appendChild(item);
  });
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Primary");
  nav.appendChild(list);
  sheet.body.appendChild(nav);

  toggle.addEventListener("click", () => {
    sheet.open(toggle, list.querySelector<HTMLAnchorElement>("[aria-current]") ?? list.querySelector("a"));
  });

  // A tapped destination must close the sheet, otherwise an in-page hash link
  // leaves it covering the section it just scrolled to.
  list.addEventListener("click", (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("a")) {
      sheet.close();
    }
  });

  // The wide layer shows every link inline, so an open compact sheet has no
  // meaning there. Left open, it would sit over a layout that has no menu.
  window.matchMedia("(min-width: 56rem)").addEventListener("change", (event: MediaQueryListEvent) => {
    if (event.matches) sheet.close();
  });
}

mountNavMarker();

function isProjectId(value: string): value is ProjectId {
  return Object.prototype.hasOwnProperty.call(PORTFOLIO.projects, value);
}

document.querySelectorAll<HTMLElement>("[data-lang-bar]").forEach((el) => {
  const key = el.getAttribute("data-lang-bar");
  if (!key || !isProjectId(key)) {
    return;
  }

  // Generated GitHub Linguist data when the project has a repository, the
  // curated split when it does not. Either way the renderer is unchanged: it
  // has never assumed a language count, and must not start now — a dozen
  // Linguist-reported languages fold to "Other" inside renderLanguageChart
  // rather than this call site needing to know that happens.
  const langs = languagesFor(key);
  if (!langs || langs.length === 0) {
    return;
  }

  renderLanguageChart(el, langs);
});

/**
 * The project timeline: a small rocket, five commits at a time.
 *
 * The rail shows a window of five with a pager, rather than every entry at
 * once: an eighteen-entry history was a wall, and the previous scroll-driven
 * reveal jittered when scrubbed quickly because it recomputed which entry was
 * open on every scroll event while open entries changed the page's height.
 * Selection is now explicit, so nothing here reacts to scrolling at all.
 *
 * Detail arrives as Markdown — the sync copies pull request bodies — so the
 * expanded card renders it rather than printing the asterisks and backticks.
 *
 * An entry without a commit link still renders; it just has no link, because
 * pretending it points somewhere would be worse than saying it does not
 * (DESIGN.md R21).
 */
function renderTimeline(mount: HTMLElement): void {
  // Newest first: the most recent commit is the card you land on. Dates are
  // month- or day-granular and several releases share one, so ties fall back to
  // authoring order reversed — otherwise 4.5.4 and 4.5.2 land in whichever
  // order the sort happened to leave them.
  const events = timelineEvents()
    .map((event, index) => ({ event, index }))
    .sort((a, b) => b.event.date.localeCompare(a.event.date) || b.index - a.index)
    .map((row) => row.event);
  const allowed = (mount.getAttribute("data-project") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(isProjectId);
  const hideProjectChip = mount.hasAttribute("data-hide-project-chip");

  const visible = events.filter(
    (event) => allowed.length === 0 || allowed.includes(event.project),
  );

  mount.replaceChildren();

  if (visible.length === 0) {
    const empty = document.createElement("p");
    empty.className = "timeline-empty";
    empty.textContent = "No timeline entries have been compiled for this project yet.";
    mount.appendChild(empty);
    return;
  }

  const cards: TimelineCard[] = visible.map((event) => {
    // Kind is not listed here: the card already ends with a chip for it, and
    // printing "Type: Feature" above a "feature" chip says it twice.
    const facts: Array<readonly [string, string]> = [
      ["Project", PORTFOLIO.projects[event.project]],
      ["Date", formatDate(event.date)],
    ];
    if (event.href !== undefined) {
      facts.push(["Source", event.href]);
    }
    return {
      date: event.date,
      dateLabel: formatDate(event.date),
      kind: event.kind,
      title: event.title,
      detail: event.detail,
      // The key the card fetches its full body by. Curated entries have none
      // and fall back to their own prose.
      ...(event.identity === undefined ? {} : { identity: event.identity }),
      ...(event.href === undefined ? {} : { href: event.href }),
      facts,
    };
  });

  // A development mount is main plus one layer on top: every build on the
  // project's develop branch since main, folded into the version they lead to.
  const onlyProject = allowed.length === 1 ? allowed[0] : undefined;
  if (mount.getAttribute("data-timeline-branch") === "develop" && onlyProject !== undefined) {
    const line = developmentFor(onlyProject);
    if (line !== undefined) {
      cards.unshift(developmentCard(line, onlyProject));
    }
  }

  mountTimelineWindow(mount, cards, { hideProjectChip });
}

/** One card for a whole development line, its builds listed inside. */
function developmentCard(line: DevelopmentLine, project: ProjectId): TimelineCard {
  const first = line.builds[0];
  const last = line.builds[line.builds.length - 1];
  const span = first === undefined || last === undefined
    ? ""
    : `${formatDate(first.date)} to ${formatDate(last.date)}`;
  const list = line.builds
    .map((build) => `- **Build ${build.build}** (${formatDate(build.date)}): ${build.title}`)
    .join("\n");
  const count = line.builds.length;
  return {
    date: last?.date ?? "",
    dateLabel: last === undefined ? "" : formatDate(last.date),
    kind: "prerelease",
    title: `${line.versionLine} (in development)`,
    summary: `${count} development builds toward ${line.version}, shown as one layer. None is a release yet.`,
    detail: `${count} development builds toward ${line.version}, shown as one layer. None is a release yet.\n\n${list}`,
    href: line.url,
    facts: [
      ["Project", PORTFOLIO.projects[project]],
      ["Builds", span === "" ? String(count) : `${count}, ${span}`],
      ["Source", line.url],
    ],
  };
}

document.querySelectorAll<HTMLElement>("[data-timeline]").forEach(renderTimeline);

mountNamedReleases((mount): readonly NamedRelease[] => {
  const key = mount.getAttribute("data-named-releases") ?? "";
  return isProjectId(key) ? namedReleasesFor(key) : [];
});

mountBuildSwitches();
mountGuestWindows();
mountDecks();

// The moving objects: their code comes only to a page that has one, and only
// when the visitor is close to it.
document.querySelectorAll<HTMLElement>("[data-object]").forEach((place) => {
  whenNear(place, "50% 0px", () => {
    void import("./objects/index.js").then((objects) => objects.mountObject(place));
  });
});

/**
 * Repository-derived figures on otherwise static pages.
 *
 * Each hook names the project it belongs to, so the markup carries the
 * relationship and this code does no string matching against page copy:
 *
 *   <span data-project-version="flinstone">4.5.4</span>
 *   <span data-project-commits="flinstone">390 commits</span>
 *   <span data-project-prs="homework-central">76 PRs</span>
 *
 * The literal text in the HTML is the fallback, not the source of truth. It is
 * what a visitor sees before the module runs, and what stays if a project has
 * no generated metadata yet — so the page is never blank or wrong, just
 * occasionally a sync behind.
 *
 * `data-project-label="false"` renders the bare number, for prose that supplies
 * its own noun.
 */
function mountRepositoryFacts(): void {
  const render = (
    attribute: string,
    value: (project: ProjectId) => number | string | undefined,
    label: (text: string) => string,
  ): void => {
    document.querySelectorAll<HTMLElement>(`[${attribute}]`).forEach((el) => {
      const key = el.getAttribute(attribute);
      if (!key || !isProjectId(key)) {
        return;
      }
      const resolved = value(key);
      if (resolved === undefined) {
        return;
      }
      const text = String(resolved);
      el.textContent = el.getAttribute("data-project-label") === "false" ? text : label(text);
    });
  };

  render("data-project-version", versionFor, (text) => text);
  render("data-project-commits", commitCountFor, (text) => `${text} commits`);
  render("data-project-prs", mergedPullRequestsFor, (text) => `${text} merged PRs`);

  // Same contract for the sync's own date: the literal in the HTML is the
  // fallback a visitor sees before this runs, not the source of truth.
  const synced = metadataSyncedAt();
  document.querySelectorAll<HTMLElement>("[data-metadata-synced]").forEach((el) => {
    el.textContent = formatDate(synced.slice(0, 10));
    if (el instanceof HTMLTimeElement) {
      el.dateTime = synced;
    }
  });
}

// Safari on a phone shows a pressed state only when somebody listens for touches.
document.addEventListener("touchstart", () => undefined, { passive: true });

mountRepositoryFacts();
mountContactDetails();
mountScrollers();

mountTopicFilters();
mountCarriedFilter();

// After the filter, so a panel it hides on load is never the open one.
mountPickers();
mountRocket();
partIsHeld();
