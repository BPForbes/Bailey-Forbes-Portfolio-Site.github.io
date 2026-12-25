import { PORTFOLIO } from "./data.js";
import {
  commitCountFor,
  languagesFor,
  mergedPullRequestsFor,
  metadataSyncedAt,
  namedReleasesFor,
  timelineEvents,
  versionFor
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
import { mountTimelineWindow } from "./timeline.js";
import { developmentFor } from "./development.js";
const partIsHeld = holdPart();
const displayToggle = document.querySelector("[data-site-header] .display-toggle");
if (displayToggle) {
  mountDisplayControl(displayToggle);
}
const footer = document.querySelector("[data-site-footer]");
if (footer) {
  const published = publishedAt();
  const year = footer.querySelector("[data-site-year]");
  if (year) year.textContent = (published ?? metadataSyncedAt()).slice(0, 4);
  const line = footer.querySelector("[data-site-published]");
  const time = line?.querySelector("time");
  if (line && time && published !== void 0) {
    time.dateTime = published;
    time.textContent = formatDate(published.slice(0, 10));
    line.hidden = false;
  }
}
mountTopicCarry();
const toggle = document.querySelector(".nav-toggle");
const links = document.querySelector(".nav-links");
if (toggle && links) {
  const sheet = createSheet({ id: "nav-sheet", title: "Menu" });
  const list = document.createElement("ul");
  list.className = "sheet-nav";
  links.querySelectorAll("a").forEach((source) => {
    const item = document.createElement("li");
    const copy = source.cloneNode(true);
    item.appendChild(copy);
    list.appendChild(item);
  });
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Primary");
  nav.appendChild(list);
  sheet.body.appendChild(nav);
  toggle.addEventListener("click", () => {
    sheet.open(toggle, list.querySelector("[aria-current]") ?? list.querySelector("a"));
  });
  list.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) {
      sheet.close();
    }
  });
  window.matchMedia("(min-width: 56rem)").addEventListener("change", (event) => {
    if (event.matches) sheet.close();
  });
}
mountNavMarker();
function isProjectId(value) {
  return Object.prototype.hasOwnProperty.call(PORTFOLIO.projects, value);
}
document.querySelectorAll("[data-lang-bar]").forEach((el) => {
  const key = el.getAttribute("data-lang-bar");
  if (!key || !isProjectId(key)) {
    return;
  }
  const langs = languagesFor(key);
  if (!langs || langs.length === 0) {
    return;
  }
  renderLanguageChart(el, langs);
});
function renderTimeline(mount) {
  const events = timelineEvents().map((event, index) => ({ event, index })).sort((a, b) => b.event.date.localeCompare(a.event.date) || b.index - a.index).map((row) => row.event);
  const allowed = (mount.getAttribute("data-project") ?? "").split(",").map((value) => value.trim()).filter(isProjectId);
  const hideProjectChip = mount.hasAttribute("data-hide-project-chip");
  const visible = events.filter(
    (event) => allowed.length === 0 || allowed.includes(event.project)
  );
  mount.replaceChildren();
  if (visible.length === 0) {
    const empty = document.createElement("p");
    empty.className = "timeline-empty";
    empty.textContent = "No timeline entries have been compiled for this project yet.";
    mount.appendChild(empty);
    return;
  }
  const cards = visible.map((event) => {
    const facts = [
      ["Project", PORTFOLIO.projects[event.project]],
      ["Date", formatDate(event.date)]
    ];
    if (event.href !== void 0) {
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
      ...event.identity === void 0 ? {} : { identity: event.identity },
      ...event.href === void 0 ? {} : { href: event.href },
      facts
    };
  });
  const onlyProject = allowed.length === 1 ? allowed[0] : void 0;
  if (mount.getAttribute("data-timeline-branch") === "develop" && onlyProject !== void 0) {
    const line = developmentFor(onlyProject);
    if (line !== void 0) {
      cards.unshift(developmentCard(line, onlyProject));
    }
  }
  mountTimelineWindow(mount, cards, { hideProjectChip });
}
function developmentCard(line, project) {
  const first = line.builds[0];
  const last = line.builds[line.builds.length - 1];
  const span = first === void 0 || last === void 0 ? "" : `${formatDate(first.date)} to ${formatDate(last.date)}`;
  const list = line.builds.map((build) => `- **Build ${build.build}** (${formatDate(build.date)}): ${build.title}`).join("\n");
  const count = line.builds.length;
  return {
    date: last?.date ?? "",
    dateLabel: last === void 0 ? "" : formatDate(last.date),
    kind: "prerelease",
    title: `${line.versionLine} (in development)`,
    summary: `${count} development builds toward ${line.version}, shown as one layer. None is a release yet.`,
    detail: `${count} development builds toward ${line.version}, shown as one layer. None is a release yet.

${list}`,
    href: line.url,
    facts: [
      ["Project", PORTFOLIO.projects[project]],
      ["Builds", span === "" ? String(count) : `${count}, ${span}`],
      ["Source", line.url]
    ]
  };
}
document.querySelectorAll("[data-timeline]").forEach(renderTimeline);
mountNamedReleases((mount) => {
  const key = mount.getAttribute("data-named-releases") ?? "";
  return isProjectId(key) ? namedReleasesFor(key) : [];
});
mountBuildSwitches();
mountGuestWindows();
mountDecks();
document.querySelectorAll("[data-object]").forEach((place) => {
  whenNear(place, "50% 0px", () => {
    void import("./objects/index.js").then((objects) => objects.mountObject(place));
  });
});
function mountRepositoryFacts() {
  const render = (attribute, value, label) => {
    document.querySelectorAll(`[${attribute}]`).forEach((el) => {
      const key = el.getAttribute(attribute);
      if (!key || !isProjectId(key)) {
        return;
      }
      const resolved = value(key);
      if (resolved === void 0) {
        return;
      }
      const text = String(resolved);
      el.textContent = el.getAttribute("data-project-label") === "false" ? text : label(text);
    });
  };
  render("data-project-version", versionFor, (text) => text);
  render("data-project-commits", commitCountFor, (text) => `${text} commits`);
  render("data-project-prs", mergedPullRequestsFor, (text) => `${text} merged PRs`);
  const synced = metadataSyncedAt();
  document.querySelectorAll("[data-metadata-synced]").forEach((el) => {
    el.textContent = formatDate(synced.slice(0, 10));
    if (el instanceof HTMLTimeElement) {
      el.dateTime = synced;
    }
  });
}
document.addEventListener("touchstart", () => void 0, { passive: true });
mountRepositoryFacts();
mountContactDetails();
mountScrollers();
mountTopicFilters();
mountCarriedFilter();
mountPickers();
mountRocket();
partIsHeld();
