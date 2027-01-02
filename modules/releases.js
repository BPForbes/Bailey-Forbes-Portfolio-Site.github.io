import { formatSpan } from "./dates.js";
import { icon } from "./icons.js";
import { attachScrollFade } from "./timeline.js";
function renderRow(release) {
  const item = document.createElement("li");
  item.className = "release-row";
  const details = document.createElement("details");
  details.className = "release-disclosure";
  const summary = document.createElement("summary");
  summary.className = "release-summary";
  const marker = document.createElement("span");
  marker.className = "release-marker";
  marker.innerHTML = icon("tag");
  const main = document.createElement("span");
  main.className = "release-main";
  const versionDate = document.createElement("span");
  versionDate.className = "release-version-date";
  const version = document.createElement("span");
  version.className = "release-version";
  version.textContent = release.version;
  const date = document.createElement("span");
  date.className = "release-date";
  date.textContent = formatSpan(release.startDate, release.endDate);
  versionDate.append(version, date);
  const summaryText = document.createElement("span");
  summaryText.className = "release-summary-text";
  summaryText.textContent = release.summary;
  main.append(versionDate, summaryText);
  const toggle = document.createElement("span");
  toggle.className = "release-toggle";
  toggle.setAttribute("aria-hidden", "true");
  summary.append(marker, main, toggle);
  const scroller = document.createElement("div");
  scroller.className = "release-body-scroll";
  const body = document.createElement("div");
  body.className = "release-body rt";
  body.tabIndex = 0;
  body.setAttribute("role", "region");
  body.setAttribute("aria-label", `${release.version}, full description`);
  const placeholder = document.createElement("p");
  placeholder.className = "release-loading";
  placeholder.textContent = release.summary;
  body.appendChild(placeholder);
  scroller.appendChild(body);
  const link = document.createElement("a");
  link.className = "release-link";
  link.href = release.url;
  link.innerHTML = `View on GitHub ${icon("arrow-up-right-from-square")}`;
  details.append(summary, scroller, link);
  item.append(details);
  let rendered = false;
  details.addEventListener("toggle", () => {
    if (!details.open || rendered) {
      return;
    }
    rendered = true;
    void fillReleaseBody(scroller, body, placeholder, release.description);
  });
  return item;
}
async function fillReleaseBody(scroller, body, placeholder, markdown) {
  try {
    const { renderCommitBody } = await import("./commitBody.js");
    if (!body.isConnected) {
      return;
    }
    renderCommitBody(body, markdown);
  } catch (error) {
    console.warn("Release body renderer failed to load", error);
    placeholder.classList.add("release-degraded");
    const note = document.createElement("p");
    note.className = "release-degraded-note";
    note.textContent = "The full description could not be loaded.";
    body.appendChild(note);
    return;
  }
  attachScrollFade(scroller, body);
}
function mountNamedReleases(releasesFor, root = document) {
  root.querySelectorAll("[data-named-releases]").forEach((mount) => {
    const releases = releasesFor(mount);
    if (releases.length === 0) {
      return;
    }
    const list = document.createElement("ol");
    list.className = "release-list";
    for (const release of releases) {
      list.appendChild(renderRow(release));
    }
    mount.replaceChildren(list);
  });
}
export {
  mountNamedReleases
};
