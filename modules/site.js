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
import { publishedAt } from "./buildInfo.js";
import { icon } from "./icons.js";
import { mountDecks } from "./deck.js";
import { mountDisplayControl } from "./display.js";
import { createSheet } from "./sheet.js";
import { mountStory } from "./story.js";
import { mountTopicFilters } from "./topics.js";
import { mountGuestWindows } from "./guestWindow.js";
import { renderLanguageChart } from "./languageChart.js";
import { mountNamedReleases } from "./releases.js";
import { mountProjectMotifs } from "./projectMotif.js";
import { mountTimelineWindow } from "./timeline.js";
import { developmentFor } from "./development.js";
import { ROUTES } from "./routes.js";
const page = document.body.getAttribute("data-page") ?? "";
const header = document.querySelector("[data-site-header]");
if (header) {
  header.innerHTML = `
      <a class="skip-link" href="#main">Skip to content</a>
      <div class="nav-wrap">
        <a class="brand" href="${ROUTES.home}">
          <span class="brand-mark" aria-hidden="true">BF</span>
          <span class="brand-text">
            <strong>Bailey Forbes</strong>
            <span>Indiana</span>
          </span>
        </a>
        <div class="nav-tools">
          <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="nav-sheet">
            <span class="nav-toggle-icon" aria-hidden="true">${icon("bars")}${icon("xmark")}</span>
            Menu
          </button>
          <ul class="nav-links" id="site-nav">
            <li><a data-nav="home" href="${ROUTES.home}">Home</a></li>
            <li><a data-nav="projects" href="${ROUTES.projects}">Projects</a></li>
            <li><a data-nav="experience" href="${ROUTES.experience}">Experience</a></li>
            <li><a data-nav="about" href="${ROUTES.about}">About</a></li>
            <li><a data-nav="contact" href="${ROUTES.contact}">Contact</a></li>
          </ul>
          <div class="display" data-display></div>
        </div>
      </div>
    `;
  const displayMount = header.querySelector("[data-display]");
  if (displayMount) {
    mountDisplayControl(displayMount);
  }
}
const footer = document.querySelector("[data-site-footer]");
if (footer) {
  const published = publishedAt();
  const synced = metadataSyncedAt();
  const year = (published ?? synced).slice(0, 4);
  footer.innerHTML = `
      <div class="wrap footer-grid">
        <p>
          \xA9 ${year} Bailey P Forbes.${published === void 0 ? "" : `
          Last published <time datetime="${published}">${formatEventDate(published.slice(0, 10))}</time>.`}
          Project timelines are compiled from public git history on
          <a href="https://github.com/BPForbes">github.com/BPForbes</a>,
          <time datetime="${synced}">${formatEventDate(synced.slice(0, 10))}</time>.
        </p>
        <ul class="footer-links">
          <li><a href="mailto:baileyforbes@rocketmail.com">${icon("envelope")}Email Bailey</a></li>
          <li><a href="https://www.linkedin.com/in/bailey-preston-forbes">${icon("linkedin-in")}LinkedIn</a></li>
          <li><a href="https://github.com/BPForbes">${icon("github")}GitHub</a></li>
          <li><a href="/bailey-forbes-resume.pdf" download="Bailey-Forbes-Resume.pdf">${icon("file-lines")}R\xE9sum\xE9</a></li>
        </ul>
      </div>
    `;
}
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
    sheet.open(toggle, list.querySelector('[aria-current="page"]') ?? list.querySelector("a"));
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
document.querySelectorAll(`[data-nav="${page}"]`).forEach((link) => {
  link.setAttribute("aria-current", "page");
});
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
function formatEventDate(iso) {
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec"
  ];
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (full !== null) {
    const month = months[Number(full[2]) - 1];
    if (month !== void 0) {
      return `${Number(full[3])} ${month} ${full[1]}`;
    }
  }
  const partial = /^(\d{4})-(\d{2})$/.exec(iso);
  if (partial !== null) {
    const month = months[Number(partial[2]) - 1];
    if (month !== void 0) {
      return `${month} ${partial[1]}`;
    }
  }
  return iso;
}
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
      ["Date", formatEventDate(event.date)]
    ];
    if (event.href !== void 0) {
      facts.push(["Source", event.href]);
    }
    return {
      date: event.date,
      dateLabel: formatEventDate(event.date),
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
  const span = first === void 0 || last === void 0 ? "" : `${formatEventDate(first.date)} to ${formatEventDate(last.date)}`;
  const list = line.builds.map((build) => `- **Build ${build.build}** (${formatEventDate(build.date)}): ${build.title}`).join("\n");
  const count = line.builds.length;
  return {
    date: last?.date ?? "",
    dateLabel: last === void 0 ? "" : formatEventDate(last.date),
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
function mountTimelineBranches(group) {
  const buttons = Array.from(group.querySelectorAll("button[data-branch]"));
  const scope = group.closest("[data-timeline-branches-scope]") ?? group.parentElement;
  if (scope === null || buttons.length === 0) {
    return;
  }
  const panels = Array.from(scope.querySelectorAll("[data-timeline-panel]"));
  const select = (branch) => {
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.branch === branch));
    }
    for (const panel of panels) {
      panel.hidden = panel.dataset.timelinePanel !== branch;
    }
  };
  for (const button of buttons) {
    button.addEventListener("click", () => select(button.dataset.branch ?? "main"));
  }
  group.hidden = false;
  select(buttons.find((button) => button.getAttribute("aria-pressed") === "true")?.dataset.branch ?? "main");
}
document.querySelectorAll("[data-timeline]").forEach(renderTimeline);
document.querySelectorAll("[data-timeline-branches]").forEach(mountTimelineBranches);
mountNamedReleases((mount) => {
  const key = mount.getAttribute("data-named-releases") ?? "";
  return isProjectId(key) ? namedReleasesFor(key) : [];
});
mountGuestWindows();
mountDecks();
mountProjectMotifs();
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
    el.textContent = formatEventDate(synced.slice(0, 10));
    if (el instanceof HTMLTimeElement) {
      el.dateTime = synced;
    }
  });
}
mountRepositoryFacts();
mountStory();
mountTopicFilters();
