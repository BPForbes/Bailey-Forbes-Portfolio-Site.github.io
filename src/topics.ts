/**
 * Topic labels and the filter that uses them.
 *
 * A topic is a technology or a practice that a piece of work actually used.
 * Each one here is evidenced by a project's repository (its Linguist language
 * split, its code, or its docs) or by the résumé; see DESIGN.md B4 for the
 * evidence behind each assignment. A topic with no item tagged with it is never
 * shown in the filter, so the list can stay ahead of the markup.
 *
 * Markup carries the topics, not this file. Anything filterable is marked
 * `data-filter-item`, and its topics are the `.chip[data-topic]` elements
 * inside it, so what a visitor reads on a card is exactly what the filter
 * matches. A chip's text must equal its topic's label here; the test suite
 * checks every page for that.
 *
 * `applySelection` and `mountCarriedFilter` let a page without the control
 * follow a `?topics=` carried from home.
 *
 * The filter is OR: an item stays visible if it has any selected topic. With
 * nothing selected everything is visible, which is also the state with
 * scripting off, because the control itself is only revealed by script.
 */

export type TopicKind = "language" | "platform" | "practice";

export interface Topic {
  readonly id: string;
  readonly label: string;
  readonly kind: TopicKind;
}

/** Display order: by kind in this order, then as listed. */
export const TOPICS: readonly Topic[] = [
  { id: "c", label: "C", kind: "language" },
  { id: "assembly", label: "Assembly", kind: "language" },
  { id: "rust", label: "Rust", kind: "language" },
  { id: "typescript", label: "TypeScript", kind: "language" },
  { id: "csharp", label: "C#", kind: "language" },
  { id: "kotlin", label: "Kotlin", kind: "language" },
  { id: "java", label: "Java", kind: "language" },

  { id: "react", label: "React", kind: "platform" },
  { id: "postgresql", label: "PostgreSQL", kind: "platform" },
  { id: "sqlite", label: "SQLite", kind: "platform" },
  { id: "firebase", label: "Firebase", kind: "platform" },
  { id: "docker", label: "Docker", kind: "platform" },
  { id: "webassembly", label: "WebAssembly", kind: "platform" },
  { id: "cloudflare", label: "Cloudflare", kind: "platform" },

  { id: "systems", label: "Systems programming", kind: "practice" },
  { id: "networking", label: "Networking", kind: "practice" },
  { id: "security", label: "Security", kind: "practice" },
  { id: "sysadmin", label: "System administration", kind: "practice" },
  { id: "ci-cd", label: "CI/CD", kind: "practice" },
  { id: "machine-learning", label: "Machine learning", kind: "practice" },
  { id: "compilers", label: "Compilers", kind: "practice" },
  { id: "quantum", label: "Quantum computing", kind: "practice" },
];

export const TOPIC_KIND_LABELS: Readonly<Record<TopicKind, string>> = {
  language: "Languages",
  platform: "Platforms",
  practice: "Practice",
};

/** Fired on `document` whenever the filter's selection is applied, with the selected topic ids. */
export const TOPIC_FILTER_CHANGE = "topicfilterchange";
export interface TopicFilterChange {
  readonly selected: readonly string[];
}

const BY_ID: ReadonlyMap<string, Topic> = new Map(TOPICS.map((topic) => [topic.id, topic]));

export function topicById(id: string): Topic | undefined {
  return BY_ID.get(id);
}

/** True when nothing is selected, or the item has at least one selected topic. */
export function matchesSelection(itemTopics: Iterable<string>, selected: ReadonlySet<string>): boolean {
  if (selected.size === 0) return true;
  for (const topic of itemTopics) {
    if (selected.has(topic)) return true;
  }
  return false;
}

/** Topic ids from a query string's `topics` parameter: known ids only, canonical order, no repeats. */
export function parseTopicsParam(search: string): string[] {
  const raw = new URLSearchParams(search).get("topics");
  if (!raw) return [];
  const wanted = new Set(raw.split(",").map((part) => part.trim().toLowerCase()));
  return TOPICS.filter((topic) => wanted.has(topic.id)).map((topic) => topic.id);
}

/** The `topics` value for a selection, in canonical order; empty when nothing is selected. */
export function serializeTopics(selected: ReadonlySet<string>): string {
  return TOPICS.filter((topic) => selected.has(topic.id))
    .map((topic) => topic.id)
    .join(",");
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** The known topic ids of an element's chips: what the filter matches it on. */
export function topicsOf(item: Element): string[] {
  return Array.from(item.querySelectorAll<HTMLElement>(".chip[data-topic]"))
    .map((chip) => chip.dataset.topic ?? "")
    .filter((id) => BY_ID.has(id));
}

/** One `[data-filter-group]` and the items inside it. */
export interface FilterGroup {
  readonly group: Element;
  readonly empty: HTMLElement;
  readonly noun: string;
  readonly members: readonly HTMLElement[];
}

/** How many filter items carry each topic. Only topics with a count are offered. */
export function presentTopics(root: ParentNode): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of Array.from(root.querySelectorAll<HTMLElement>("[data-filter-item]"))) {
    for (const id of new Set(topicsOf(item))) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Hide the items of every group that do not match, mark the matching chips,
 * and show each group's empty line when nothing in it is left. Returns how
 * many items stay visible. Both the home filter and the carried filter on
 * the Projects page call this, so there is one copy of the matching.
 */
export function applySelection(groups: readonly FilterGroup[], selected: ReadonlySet<string>): number {
  let shown = 0;
  for (const { members, empty } of groups) {
    for (const item of members) {
      item.hidden = !matchesSelection(topicsOf(item), selected);
      if (!item.hidden) shown += 1;
      item.querySelectorAll<HTMLElement>(".chip[data-topic]").forEach((chip) => {
        chip.toggleAttribute("data-match", selected.has(chip.dataset.topic ?? ""));
      });
    }
    empty.hidden = selected.size === 0 || members.some((item) => !item.hidden);
  }
  return shown;
}

/** Groups give the status line its nouns and get an empty-state line of their own. */
export function collectGroups(root: ParentNode = document): FilterGroup[] {
  const items = Array.from(root.querySelectorAll<HTMLElement>("[data-filter-item]"));
  return Array.from(root.querySelectorAll<HTMLElement>("[data-filter-group]")).map((group) => {
    const empty = document.createElement("p");
    empty.className = "filter-empty";
    empty.hidden = true;
    empty.textContent = group.dataset.filterEmpty ?? "Nothing here matches the selected topics.";
    group.after(empty);
    return {
      group,
      empty,
      noun: group.dataset.filterNoun ?? "item",
      members: items.filter((item) => group.contains(item)),
    };
  });
}

/** Topic labels in display order, for a status line. */
function labelsOf(selected: ReadonlySet<string>): string[] {
  return TOPICS.filter((topic) => selected.has(topic.id)).map((topic) => topic.label);
}

/**
 * The Projects page (and any page with filterable items but no control) follows
 * the `?topics=` carried from home: it hides what does not match and fills the
 * banner. It never writes the URL; only the control on home does.
 */
export function mountCarriedFilter(): void {
  if (document.querySelector("[data-topic-filter]")) return;
  const banner = document.querySelector<HTMLElement>("[data-topic-banner]");
  const groups = collectGroups();
  if (!banner || groups.length === 0) return;
  const text = banner.querySelector<HTMLElement>("[data-topic-banner-text]") ?? banner;

  const render = (): void => {
    const available = presentTopics(document);
    const selected = new Set(parseTopicsParam(window.location.search).filter((id) => available.has(id)));
    applySelection(groups, selected);
    banner.hidden = selected.size === 0;
    const parts = groups
      .filter(({ members }) => members.length > 0)
      .map(({ members, noun }) => `${members.filter((item) => !item.hidden).length} of ${plural(members.length, noun)}`);
    text.textContent = `Showing ${parts.join(" and ")} tagged ${labelsOf(selected).join(" or ")}.`;
  };
  render();
  window.addEventListener("popstate", render);
}

/**
 * Build every `[data-topic-filter]` control on the page and wire it to the
 * page's `[data-filter-item]` elements. One selection per page: if a page had
 * two controls they would share it.
 */
export function mountTopicFilters(): void {
  const mounts = Array.from(document.querySelectorAll<HTMLElement>("[data-topic-filter]"));
  if (mounts.length === 0) return;

  const counts = presentTopics(document);
  const present = TOPICS.filter((topic) => counts.has(topic.id));
  if (present.length === 0) return;

  const groups = collectGroups();

  const selected = new Set(parseTopicsParam(window.location.search).filter((id) => counts.has(id)));
  const buttons: HTMLButtonElement[] = [];
  const statuses: HTMLElement[] = [];
  const clears: HTMLButtonElement[] = [];
  const summaries: HTMLElement[] = [];

  const apply = (announce: boolean): void => {
    applySelection(groups, selected);
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(selected.has(button.dataset.topicToggle ?? "")));
    }
    for (const clear of clears) clear.disabled = selected.size === 0;
    for (const summary of summaries) {
      summary.textContent = selected.size === 0 ? "" : `${selected.size} selected`;
    }

    if (announce) {
      const labels = labelsOf(selected);
      const parts = groups
        .filter(({ members }) => members.length > 0)
        .map(({ members, noun }) => `${members.filter((item) => !item.hidden).length} of ${plural(members.length, noun)}`);
      const text =
        selected.size === 0
          ? "Showing everything."
          : `Showing ${parts.join(" and ")} tagged ${labels.join(" or ")}.`;
      for (const status of statuses) status.textContent = text;
    }

    // Other parts of the page (the newsletter form) follow the selection.
    document.dispatchEvent(new CustomEvent<TopicFilterChange>(TOPIC_FILTER_CHANGE, { detail: { selected: [...selected] } }));

    // Shareable state, without adding a history entry per click.
    const url = new URL(window.location.href);
    const value = serializeTopics(selected);
    if (value) url.searchParams.set("topics", value);
    else url.searchParams.delete("topics");
    // Commas are legal in a query; keep the shared link readable (?topics=rust,c).
    const href = url.href.replace(/%2C/gi, ",");
    if (href !== window.location.href) window.history.replaceState(null, "", href);
  };

  // Twenty-odd toggles fill a phone's screen before any work appears, so the
  // groups sit in a native disclosure: open on the wide layer, closed on the
  // compact one unless a shared link already selected something.
  const wide = window.matchMedia("(min-width: 56rem)").matches;

  mounts.forEach((mount, mountIndex) => {
    const disclosure = document.createElement("details");
    disclosure.className = "topic-disclosure";
    disclosure.open = wide || selected.size > 0;
    const summary = document.createElement("summary");
    summary.className = "topic-summary";
    summary.innerHTML = `<span class="disclosure-toggle" aria-hidden="true"></span><span>Choose topics</span><span class="topic-selected"></span>`;
    summaries.push(summary.querySelector(".topic-selected") as HTMLElement);
    const body = document.createElement("div");
    body.className = "topic-filter-body";

    for (const kind of Object.keys(TOPIC_KIND_LABELS) as TopicKind[]) {
      const ofKind = present.filter((topic) => topic.kind === kind);
      if (ofKind.length === 0) continue;
      const labelId = `topic-kind-${kind}-${mountIndex}`;
      const group = document.createElement("div");
      group.className = "topic-group";
      group.setAttribute("role", "group");
      group.setAttribute("aria-labelledby", labelId);
      const label = document.createElement("p");
      label.className = "topic-group-label";
      label.id = labelId;
      label.textContent = TOPIC_KIND_LABELS[kind];
      const list = document.createElement("div");
      list.className = "topic-options";
      for (const topic of ofKind) {
        const count = counts.get(topic.id) ?? 0;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "topic-btn";
        button.dataset.topicToggle = topic.id;
        button.setAttribute("aria-pressed", "false");
        button.innerHTML = `<span class="topic-btn-label"></span><span class="topic-count" aria-hidden="true">${count}</span><span class="visually-hidden">, ${plural(count, "item")}</span>`;
        (button.querySelector(".topic-btn-label") as HTMLElement).textContent = topic.label;
        button.addEventListener("click", () => {
          if (selected.has(topic.id)) selected.delete(topic.id);
          else selected.add(topic.id);
          apply(true);
        });
        buttons.push(button);
        list.appendChild(button);
      }
      group.append(label, list);
      body.appendChild(group);
    }

    disclosure.append(summary, body);

    const footer = document.createElement("div");
    footer.className = "topic-filter-footer";
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "btn btn-ghost topic-clear";
    clear.textContent = "Clear topics";
    clear.addEventListener("click", () => {
      selected.clear();
      apply(true);
      buttons[0]?.focus();
    });
    clears.push(clear);
    const status = document.createElement("p");
    status.className = "topic-status";
    status.setAttribute("role", "status");
    statuses.push(status);
    footer.append(clear, status);

    mount.append(disclosure, footer);
    mount.hidden = false;
  });

  apply(selected.size > 0);
}
