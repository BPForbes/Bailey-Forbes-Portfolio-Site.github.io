import { icon } from "./icons.js";
import { openPanelOf } from "./picker.js";
import { setOff, sharedVerification } from "./turnstile.js";
import { NEWSLETTER_API, choiceRowsOf, freshManageToken, chosenKinds, preferences, subscribe } from "./newsletter-api.js";
import { canonicalTopics, matchingIds, mirrorMatches, mirrorOnEdit, mirrorOnFilter, mirrorReset, projectChoice, restoredTicks } from "./newsletter-mirror.js";
import { TOPICS, TOPIC_FILTER_CHANGE, TOPIC_KIND_LABELS, parseTopicsParam, presentTopics, topicById, topicsOf } from "./topics.js";
const TONE_ICON = {
  wait: "circle-notch",
  ok: "circle-check",
  error: "circle-exclamation"
};
const MANAGE_PREFIX = "#newsletter-manage=";
const NO_KIND = "Choose at least one kind of update: project releases, experience updates, or both.";
const NO_MATCH = "None of the projects that send releases match the topics you chose. Tick a project by name, or untick newsletter topics to get every project.";
const NO_ROLE_MATCH = "None of the roles in Experience match the topics you chose. Untick newsletter topics to get every role.";
const GROUP_LABELS = { ...TOPIC_KIND_LABELS, practice: "Practices" };
const FOLLOWING = "Languages, platforms and practices follow Filter by topic above until you change one.";
const STOPPED = "You changed the topics, so they no longer follow Filter by topic. Match my filter copies it again.";
const PROJECTS_OFF = "Tick Project releases to choose";
const form = document.querySelector("#newsletter-form");
const status = document.querySelector("#newsletter-status");
const joined = (names) => names.length <= 1 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const countText = (count) => count ? `${count} chosen` : "";
const chosenIn = (boxes) => boxes.filter((box) => box.checked).map((box) => box.value);
function disclosureOf(label) {
  const details = document.createElement("details");
  details.className = "newsletter-topics-disclosure";
  const summary = document.createElement("summary");
  summary.className = "newsletter-topics-summary";
  const toggle = document.createElement("span");
  toggle.className = "disclosure-toggle";
  toggle.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.textContent = label;
  const count = document.createElement("span");
  count.className = "newsletter-topics-count";
  summary.append(toggle, text, count);
  details.append(summary);
  return { details, count };
}
function pickerGroup(label, name, options) {
  const { details, count } = disclosureOf(label);
  const fieldset = document.createElement("fieldset");
  fieldset.className = "kinds newsletter-topic-group";
  const legend = document.createElement("legend");
  legend.className = "visually-hidden";
  legend.textContent = label;
  fieldset.append(legend);
  const boxes = options.map((option) => {
    const row = document.createElement("label");
    row.className = "consent";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = name;
    box.value = option.id;
    box.autocomplete = "off";
    const text = document.createElement("span");
    text.textContent = option.label;
    row.append(box, text);
    fieldset.append(row);
    return box;
  });
  details.append(fieldset);
  return { details, count, boxes };
}
if (form && status && NEWSLETTER_API) {
  const button = form.querySelector('button[type="submit"]');
  const remove = form.querySelector("[data-newsletter-remove]");
  const scope = form.querySelector("[data-newsletter-scope]");
  const current = form.querySelector("[data-newsletter-current]");
  const projectsBox = form.querySelector('input[name="kind-projects"]');
  const experienceBox = form.querySelector('input[name="kind-experience"]');
  const kindsBox = form.querySelector("[data-newsletter-kinds]");
  const kindsFields = [projectsBox, experienceBox];
  const kinds = () => chosenKinds(projectsBox.checked, experienceBox.checked);
  const tiles = Array.from(document.querySelectorAll("[data-newsletter-project]"));
  const nameOf = (tile) => document.getElementById(tile.getAttribute("aria-labelledby") ?? "")?.textContent?.trim() || (tile.dataset.newsletterProject ?? "");
  const nameById = new Map(tiles.map((tile) => [tile.dataset.newsletterProject ?? "", nameOf(tile)]));
  const projectItems = tiles.map((tile) => ({ id: tile.dataset.newsletterProject ?? "", topics: topicsOf(tile) }));
  const roleItems = Array.from(document.querySelectorAll('article[id^="role-"][data-filter-item]')).map((entry) => ({ id: entry.id, topics: topicsOf(entry) }));
  const counts = presentTopics(document);
  const present = TOPICS.filter((topic) => counts.has(topic.id));
  let filter = parseTopicsParam(window.location.search).filter((id) => counts.has(id));
  let mirror = mirrorReset(filter);
  const picker = form.querySelector("[data-newsletter-topics]");
  const topicGroups = [];
  let projectGroup;
  let topicCount;
  let mirrorNote;
  let matchButton;
  let disclosure;
  if (picker && (present.length || tiles.length)) {
    const outer = disclosureOf("Newsletter topics");
    disclosure = outer.details;
    disclosure.open = filter.length > 0;
    topicCount = outer.count;
    const body = document.createElement("div");
    body.className = "newsletter-topics-body";
    for (const kind of Object.keys(GROUP_LABELS)) {
      const ofKind = present.filter((topic) => topic.kind === kind);
      if (ofKind.length) topicGroups.push(pickerGroup(GROUP_LABELS[kind], "newsletter-topic", ofKind));
    }
    if (tiles.length) {
      projectGroup = pickerGroup("Projects", "newsletter-project", projectItems.map(({ id }) => ({ id, label: nameById.get(id) ?? id })));
    }
    body.append(...[...topicGroups, ...projectGroup ? [projectGroup] : []].map((group) => group.details));
    disclosure.append(body);
    mirrorNote = document.createElement("p");
    mirrorNote.className = "source-note";
    matchButton = document.createElement("button");
    matchButton.type = "button";
    matchButton.className = "btn btn-ghost";
    matchButton.textContent = "Match my filter";
    picker.append(disclosure, mirrorNote, matchButton);
    picker.hidden = false;
  }
  const topicBoxes = topicGroups.flatMap((group) => group.boxes);
  const projectBoxes = projectGroup?.boxes ?? [];
  const groups = () => [...topicGroups, ...projectGroup ? [projectGroup] : []];
  const ticked = () => projectsBox.checked ? chosenIn(projectBoxes) : [];
  const choice = () => projectChoice(projectItems, mirror.selected, ticked());
  const roleChoice = () => matchingIds(roleItems, mirror.selected);
  let locked = false;
  const renderTopics = () => {
    const chosen = new Set(mirror.selected);
    for (const box of topicBoxes) {
      box.checked = chosen.has(box.value);
      box.disabled = locked;
    }
    for (const box of projectBoxes) box.disabled = locked || !projectsBox.checked;
    for (const group of topicGroups) group.count.textContent = countText(chosenIn(group.boxes).length);
    if (projectGroup) projectGroup.count.textContent = projectsBox.checked ? countText(ticked().length) : PROJECTS_OFF;
    if (topicCount) topicCount.textContent = countText(chosen.size + ticked().length);
    if (mirrorNote) mirrorNote.textContent = mirror.edited ? STOPPED : FOLLOWING;
    if (matchButton) matchButton.disabled = mirrorMatches(mirror, filter);
  };
  const openChosen = () => {
    for (const group of groups()) if (chosenIn(group.boxes).length) group.details.open = true;
  };
  const notice = (text, tone) => {
    if (tone === void 0) {
      status.textContent = text;
      delete status.dataset.tone;
      return;
    }
    const words = document.createElement("span");
    words.textContent = text;
    status.innerHTML = icon(TONE_ICON[tone]);
    status.append(words);
    status.dataset.tone = tone;
  };
  let manageToken = window.location.hash.startsWith(MANAGE_PREFIX) ? window.location.hash.slice(MANAGE_PREFIX.length) : "";
  let nextLink;
  const offerNextLink = (token) => {
    if (!current) return;
    if (!nextLink) {
      nextLink = document.createElement("p");
      nextLink.className = "source-note";
      current.after(nextLink);
    }
    const link = document.createElement("a");
    link.href = `${window.location.pathname}${window.location.search}${MANAGE_PREFIX}${token}`;
    link.textContent = "Change my newsletter choice";
    nextLink.replaceChildren("Links in earlier emails open your choice as it was when they were sent. To start from this choice next time, bookmark this link: ", link, ".");
  };
  const verification = manageToken ? void 0 : sharedVerification();
  let sending = false;
  let removed = false;
  let loaded = false;
  let loadSubscription;
  let address = "";
  const showCurrent = (result) => {
    if (!current || !address) return;
    const { all, projects, experience } = result;
    const names = (projects ?? []).map((id) => nameById.get(id) ?? id);
    const releases = all ? "releases from every project" : names.length ? `releases from ${joined(names)}` : "";
    const parts = [releases, experience ? "experience updates" : ""].filter(Boolean);
    const rows = choiceRowsOf(result).map(([label, value]) => `${label}: ${value}`).join("; ");
    current.textContent = `Updates for ${address}: ${parts.length ? parts.join(" and ") : "none"}.${rows ? ` Your choice: ${rows}.` : ""}`;
    current.hidden = false;
  };
  const refresh = () => {
    setOff(button, removed || sending || !manageToken && verification?.state !== "ready");
    if (remove) remove.disabled = removed || sending;
  };
  const describe = () => {
    if (!scope) return;
    const chosen = kinds();
    if (!chosen.length) {
      scope.textContent = "Nothing is ticked yet: choose project releases, experience updates, or both.";
      return;
    }
    const wantsProjects = chosen.includes("projects");
    const wantsExperience = chosen.includes("experience");
    const verb = manageToken ? "Saving gives you" : "You will get";
    const byName = ticked().length > 0;
    if (!mirror.selected.length && byName) {
      const names = joined((choice() ?? []).map((id) => nameById.get(id) ?? id));
      scope.textContent = `${verb} releases from ${names}${wantsExperience ? ", and experience updates" : ""}.`;
      return;
    }
    if (!mirror.selected.length) {
      const parts2 = [wantsProjects ? "releases from every project" : "", wantsExperience ? "experience updates" : ""].filter(Boolean);
      scope.textContent = `${verb} ${parts2.join(" and ")}. To get only some, choose newsletter topics${wantsProjects ? " or projects" : ""} below.`;
      return;
    }
    const projects = wantsProjects ? choice() : void 0;
    const roles = wantsExperience ? roleChoice() : void 0;
    const misses = [projects?.length === 0 ? NO_MATCH : "", roles?.length === 0 ? NO_ROLE_MATCH : ""].filter(Boolean);
    if (misses.length) {
      scope.textContent = misses.join(" ");
      return;
    }
    const what = wantsProjects && wantsExperience ? "Project releases and experience updates" : wantsProjects ? "Project releases" : "Experience updates";
    const labels = mirror.selected.map((id) => topicById(id)?.label ?? id).join(" or ");
    const parts = [
      projects ? `releases from ${joined(projects.map((id) => nameById.get(id) ?? id))}` : "",
      roles ? `changes to ${roles.length} ${roles.length === 1 ? "role" : "roles"}` : ""
    ].filter(Boolean);
    scope.textContent = `${what} tagged ${labels}${byName ? ", plus the projects you ticked" : ""}: ${parts.join("; ")}.`;
  };
  document.addEventListener(TOPIC_FILTER_CHANGE, (event) => {
    filter = canonicalTopics(event.detail.selected);
    mirror = mirrorOnFilter(mirror, filter);
    renderTopics();
    describe();
  });
  for (const box of topicBoxes) {
    box.addEventListener("change", () => {
      mirror = mirrorOnEdit(mirror, box.value, box.checked);
      if (mirrorMatches(mirror, filter)) mirror = mirrorReset(filter);
      renderTopics();
      describe();
    });
  }
  matchButton?.addEventListener("click", () => {
    mirror = mirrorReset(filter);
    renderTopics();
    describe();
    if (disclosure) disclosure.open = true;
    openChosen();
    const first = topicGroups.find((group) => chosenIn(group.boxes).length) ?? topicGroups[0];
    if (first) first.details.open = true;
    (first?.boxes.find((box) => box.checked) ?? first?.boxes[0])?.focus();
  });
  for (const box of projectBoxes) {
    box.addEventListener("change", () => {
      renderTopics();
      describe();
    });
  }
  renderTopics();
  openChosen();
  describe();
  const kindChange = () => {
    renderTopics();
    describe();
    if (!kinds().length) return;
    kindsBox.removeAttribute("aria-describedby");
    if (status.textContent?.includes(NO_KIND)) notice("Ready to subscribe.");
  };
  projectsBox.addEventListener("change", kindChange);
  experienceBox.addEventListener("change", kindChange);
  form.hidden = false;
  if (!manageToken && window.location.hash === "#newsletter-form" && !Array.isArray(window.history.state?.open)) {
    openPanelOf(form);
    form.scrollIntoView({ block: "start" });
  }
  if (manageToken) {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#newsletter-form`);
    for (const part of Array.from(form.querySelectorAll("[data-newsletter-signup]"))) {
      part.hidden = true;
      for (const input of Array.from(part.querySelectorAll("input"))) input.disabled = true;
    }
    button.textContent = "Save my choice";
    if (remove) remove.hidden = false;
    openPanelOf(form);
    form.scrollIntoView({ block: "start" });
    const load = async () => {
      notice("Loading your subscription\u2026", "wait");
      sending = true;
      kindsFields.forEach((box) => {
        box.disabled = true;
      });
      locked = true;
      renderTopics();
      refresh();
      const result = await preferences(manageToken, "read");
      sending = false;
      if (!result.ok) {
        if (result.retry) {
          button.textContent = "Try again";
          notice(`${result.message} Press Try again to reload your subscription.`, "error");
        } else {
          removed = true;
          notice(result.message, "error");
        }
        refresh();
        return;
      }
      kindsFields.forEach((box) => {
        box.disabled = false;
      });
      locked = false;
      projectsBox.checked = result.all === true || (result.projects?.length ?? 0) > 0;
      experienceBox.checked = result.experience === true;
      const stored = canonicalTopics(result.topics ?? []).filter((id) => counts.has(id));
      const names = new Set(restoredTicks(projectItems, stored, result.projects ?? [], result.all === true));
      for (const box of projectBoxes) box.checked = names.has(box.value);
      mirror = stored.length || names.size ? { selected: stored, edited: !mirrorMatches({ selected: stored, edited: false }, filter) } : mirrorReset(filter);
      renderTopics();
      if ((stored.length || names.size) && disclosure) disclosure.open = true;
      openChosen();
      loaded = true;
      button.textContent = "Save my choice";
      address = result.email ?? "";
      showCurrent(result);
      describe();
      notice("Choose what to get, and newsletter topics or projects if you want only some, then save.");
      refresh();
    };
    void load();
    loadSubscription = load;
    remove?.addEventListener("click", async () => {
      if (sending || removed) return;
      sending = true;
      refresh();
      notice("Removing your address\u2026", "wait");
      const result = await preferences(manageToken, "delete");
      sending = false;
      removed = result.ok;
      notice(result.message, result.ok ? "ok" : "error");
      if (result.ok && current) current.hidden = true;
      if (result.ok) nextLink?.remove();
      refresh();
    });
  } else {
    verification?.onChange((state) => {
      refresh();
      if (sending) return;
      if (state === "ready" && /^(Loading verification|Verification expired)/.test(status.textContent ?? "")) notice("Ready to subscribe.");
      if (state === "expired") notice("Verification expired. Please do the robot check again.", "error");
      if (state === "unavailable") notice("Verification unavailable. Please try again later.", "error");
    });
    if (!verification) notice("Verification could not load. Please try again later.", "error");
  }
  refresh();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending || removed) return;
    if (manageToken && !loaded) {
      await loadSubscription?.();
      return;
    }
    if (!form.reportValidity()) return;
    const chosen = kinds();
    if (!chosen.length) {
      kindsBox.setAttribute("aria-describedby", status.id);
      notice(NO_KIND, "error");
      projectsBox.focus();
      return;
    }
    const projects = chosen.includes("projects") ? choice() : void 0;
    if (projects?.length === 0) {
      notice(NO_MATCH, "error");
      return;
    }
    const roles = chosen.includes("experience") ? roleChoice() : void 0;
    if (roles?.length === 0) {
      notice(NO_ROLE_MATCH, "error");
      return;
    }
    const request = { kinds: chosen, topics: mirror.selected, projects, roles };
    if (manageToken) {
      sending = true;
      refresh();
      notice("Saving your choice\u2026", "wait");
      try {
        const result = await preferences(manageToken, "save", request);
        notice(result.message, result.ok ? "ok" : "error");
        if (result.ok) {
          showCurrent(result);
          const fresh = freshManageToken(result);
          if (fresh) {
            manageToken = fresh;
            offerNextLink(fresh);
          }
        }
      } finally {
        sending = false;
        refresh();
      }
      return;
    }
    if (!verification || verification.state !== "ready") return;
    const email = new FormData(form).get("email");
    sending = true;
    refresh();
    notice("Signing you up\u2026", "wait");
    try {
      const token = await verification.take();
      const result = token ? await subscribe(String(email ?? ""), token, request) : { ok: false, message: "Verification expired. Please do the robot check again." };
      notice(result.message, result.ok ? "ok" : "error");
      if (result.ok) {
        form.reset();
        mirror = mirrorReset(filter);
        renderTopics();
        describe();
      }
    } finally {
      sending = false;
      refresh();
    }
  });
}
