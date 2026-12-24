/**
 * The "What if" demo on the DevOps team page: read a project, set up the team
 * and the goal board for it, and play a sprint.
 *
 * Reading happens in the browser and changes nothing (src/whatif-source.ts). The
 * sprint comes from a model behind the demo Worker when one is connected and the
 * visitor passes the human check, and from the script otherwise; either way the
 * board's own rules decide what is shown (src/whatif-sprint.ts), and the page
 * says which of the two it was.
 *
 * Every word from a project or a model is put in with `textContent`.
 */
import { prefersReducedMotion } from "./display.js";
import { icon } from "./icons.js";
import { mountSprint } from "./sprint.js";
import { createVerification, loadTurnstile, type Verification } from "./turnstile.js";
import { WHATIF_ACTION, WHATIF_API, runWithModel, type NoPlan } from "./whatif-api.js";
import { buildSnapshot, detectLanguages, plainText, projectFacts, LIMITS, type DetectedLanguage, type Snapshot } from "./whatif-project.js";
import { ReadError, filesFromEntry, filesFromInput, parseRepoLink, readFiles, readRepo, type Project } from "./whatif-source.js";
import { checkPlan, scriptedPlan, starterGoals, type CheckedPlan, type DemoStep, type Goal } from "./whatif-sprint.js";

type Tone = "wait" | "ok" | "error";
const TONE_ICON = { wait: "circle-notch", ok: "circle-check", error: "circle-exclamation" } as const;

function make(tag: string, text?: string, className?: string): HTMLElement {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className !== undefined) el.className = className;
  return el;
}

function say(line: HTMLElement, text: string, tone?: Tone): void {
  if (tone === undefined) {
    line.textContent = text;
    delete line.dataset.tone;
    return;
  }
  line.innerHTML = icon(TONE_ICON[tone]);
  line.append(make("span", text));
  line.dataset.tone = tone;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const WHY: Readonly<Record<NoPlan, string>> = {
  "used-up": "Today’s free model runs are used up. They start again at midnight UTC.",
  "slow-down": "That is a lot of runs in a short time, so the model is resting. Try it again in a minute.",
  check: "The human check did not go through, so the model was not asked.",
  failed: "The model did not give a usable plan this time.",
};

/** Move the reader, and a screen reader, to what has just appeared. */
function goTo(heading: HTMLElement): void {
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/** What the page read, worked out once per project. */
interface Loaded {
  readonly name: string;
  readonly project: Project;
  readonly languages: readonly DetectedLanguage[];
  readonly goals: readonly Goal[];
  readonly snapshot: Snapshot;
}

function load(project: Project): Loaded {
  const languages = detectLanguages(project.paths);
  return {
    name: plainText(project.name, LIMITS.name) || "this project",
    project, languages,
    goals: starterGoals(projectFacts(project.paths), languages),
    snapshot: buildSnapshot(project.name, project.paths, project.texts),
  };
}

/** The snapshot as the model would be handed it, for the visitor to read first. */
export function snapshotText({ name, fileCount, paths, texts }: Snapshot): string {
  return [
    `Project: ${name}`, `Files: ${fileCount}`, "", ...paths,
    ...texts.flatMap(({ path, text }) => ["", `--- ${path} ---`, text]),
  ].join("\n");
}

/** Each copy of the page's own sprint figure needs ids of its own. */
function freshIds(root: HTMLElement, suffix: string): void {
  root.querySelectorAll<HTMLElement>("[id]").forEach((el) => {
    const was = el.id;
    el.id = `${was}-${suffix}`;
    root.querySelectorAll(`[aria-labelledby="${was}"]`).forEach((user) => user.setAttribute("aria-labelledby", el.id));
  });
}

/** Put the project's goals on a board as cards, all in one column or where `at` says. */
function fillBoard(board: HTMLElement, goals: readonly Goal[], at: (goal: Goal) => string): void {
  board.querySelectorAll("[data-goal]").forEach((card) => card.remove());
  for (const goal of goals) {
    const card = make("li", goal.title, "board-card");
    card.dataset.goal = goal.id;
    board.querySelector(`[data-board-state="${at(goal)}"] [data-board-cards]`)?.append(card);
  }
}

function stepItem(step: DemoStep): HTMLElement {
  const item = make("li");
  item.dataset.stop = step.stop;
  item.dataset.day = String(step.day);
  item.dataset.goals = [...step.goals].map(([id, state]) => `${id}:${state}`).join(" ");
  item.toggleAttribute("data-sent-back", step.sentBack);
  item.append(make("strong", step.title), " ", make("span", step.note));
  return item;
}

function start(section: HTMLElement): void {
  const find = <T extends HTMLElement>(name: string): T | null => section.querySelector<T>(`[data-wi-${name}]`);
  const template = document.querySelector<HTMLElement>("#sprint [data-sprint]")?.cloneNode(true) as HTMLElement | undefined;
  const body = find("body");
  const form = find<HTMLFormElement>("link");
  const url = section.querySelector<HTMLInputElement>("#wi-url");
  const drop = find("drop");
  const folder = find<HTMLInputElement>("folder");
  const choose = find<HTMLButtonElement>("choose");
  const status = find("status");
  const setup = find("setup");
  const title = find("setup-title");
  const facts = find("facts");
  const boardBox = find("board");
  const notice = find("notice");
  const sent = find<HTMLDetailsElement>("sent");
  const sentText = find("sent-text");
  const check = find("check");
  const run = find<HTMLButtonElement>("run");
  const script = find<HTMLButtonElement>("script");
  const runStatus = find("run-status");
  const result = find("result");
  if (!template || !body || !form || !url || !drop || !folder || !choose || !status || !setup || !title || !facts || !boardBox
    || !notice || !sent || !sentText || !check || !run || !script || !runStatus || !result) return;

  let loaded: Loaded | undefined;
  // Only the newest reading or run may change the page.
  let turn = 0;
  let runs = 0;
  let verification: Verification | undefined;
  let running = false;

  const busy = (on: boolean): void => {
    for (const button of [form.querySelector("button"), choose]) if (button) button.disabled = on;
  };

  const row = (term: string, ...details: (string | HTMLElement)[]): void => {
    const detail = make("dd");
    detail.append(...details);
    facts.append(make("dt", term), detail);
  };

  const showSetup = (next: Loaded): void => {
    const { project, languages, goals, name } = next;
    loaded = next;
    title.textContent = `The setup for ${name}`;
    facts.replaceChildren();

    row("Files", [
      `${plural(project.paths.length, "file")} found${project.partial ? " in the first part of a large project" : ""}.`,
      "The page reads their names, the README and up to four manifests.",
      project.secrets > 0 ? `${plural(project.secrets, "file")} that may hold secrets ${project.secrets === 1 ? "was" : "were"} left out, unopened.` : "",
    ].join(" ").trim());

    const shown = languages.slice(0, 5).map((each) => each.name);
    const more = languages.length - shown.length;
    row("Languages", shown.length === 0
      ? "None that the tool has setup data for. The Researcher would ask you how it is built."
      : `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}.`);

    const [main] = languages;
    if (main) {
      const checks = make("ul", undefined, "wi-checks");
      for (const each of main.checks.slice(0, 5)) {
        const item = make("li");
        item.append(make("code", each));
        checks.append(item);
      }
      row(`The tool’s checks for ${main.name}`, checks);
    }
    row("Team", "Twelve roles, routed by an Orchestrator that never codes. Another team reviews each change.");

    const list = make("ul", undefined, "wi-goals");
    for (const goal of goals) {
      const item = make("li");
      item.append(make("strong", goal.title), ` Done when: ${goal.done}`);
      list.append(item);
    }
    row("First goals", list);

    const board = template.querySelector<HTMLElement>(".board")?.cloneNode(true) as HTMLElement | undefined;
    if (board) {
      freshIds(board, "setup");
      fillBoard(board, goals, () => "backlog");
      board.setAttribute("aria-label", `Goal board for ${name}`);
      const wrap = make("div", undefined, "sprint");
      wrap.append(board);
      boardBox.replaceChildren(wrap);
    }

    sentText.textContent = snapshotText(next.snapshot);
    result.hidden = true;
    result.replaceChildren();
    say(runStatus, "");
    setup.hidden = false;
    // Turnstile is fetched only once there is something to run.
    if (WHATIF_API !== "") verification ??= createVerification(loadTurnstile(), check, WHATIF_ACTION);
    goTo(title);
  };

  const read = async (what: string, reading: () => Promise<Project>): Promise<void> => {
    const mine = ++turn;
    busy(true);
    say(status, `Reading ${what}…`, "wait");
    try {
      const project = await reading();
      if (mine !== turn) return;
      say(status, "Read. The board is set up below.", "ok");
      busy(false);
      showSetup(load(project));
    } catch (error) {
      if (mine !== turn) return;
      say(status, error instanceof ReadError ? error.message : "That project could not be read. Try again, or try another one.", "error");
      busy(false);
    }
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const ref = parseRepoLink(url.value);
    const problem = url.value.trim() === "" ? "Paste a link to a public repository first."
      : ref === undefined ? "That does not look like a link to a repository. Try one like https://github.com/owner/project."
      : ref === "unsupported" ? "This page can read GitHub, GitLab.com and Bitbucket. For another host, clone the project and use its folder."
      : undefined;
    if (problem !== undefined || ref === undefined || ref === "unsupported") {
      url.setAttribute("aria-invalid", "true");
      say(status, problem ?? "", "error");
      url.focus();
      return;
    }
    url.removeAttribute("aria-invalid");
    void read(ref.path, () => readRepo(ref));
  });

  choose.addEventListener("click", () => folder.click());
  folder.addEventListener("change", () => {
    const { name, files } = filesFromInput(Array.from(folder.files ?? []));
    folder.value = "";
    // A browser that cannot choose folders hands over loose files, and some hand over nothing for an empty one.
    if (files.length > 0) void read(name, () => readFiles(name, files));
    else say(status, "No folder came through. This browser may not be able to choose one, so try a link instead.", "error");
  });

  // Entering a child fires before leaving its parent, so count both.
  let over = 0;
  const hover = (by: number): void => {
    over = by === 0 ? 0 : Math.max(0, over + by);
    drop.toggleAttribute("data-over", over > 0);
  };
  const holdsFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes("Files") ?? false;
  drop.addEventListener("dragenter", (event) => { if (holdsFiles(event)) { event.preventDefault(); hover(1); } });
  drop.addEventListener("dragleave", (event) => { if (holdsFiles(event)) hover(-1); });
  drop.addEventListener("dragover", (event) => { if (holdsFiles(event)) event.preventDefault(); });
  drop.addEventListener("drop", (event) => {
    if (!holdsFiles(event)) return;
    event.preventDefault();
    hover(0);
    if (choose.disabled) return;
    // The entries are gone once this handler returns, so take the folder now.
    const entries = Array.from(event.dataTransfer?.items ?? [], (item) => item.webkitGetAsEntry?.() ?? null);
    const root = entries.find((entry): entry is FileSystemDirectoryEntry => entry?.isDirectory ?? false);
    if (!root) {
      say(status, "That is not a folder. Drop the project’s whole folder, or choose it with the button.", "error");
      return;
    }
    void read(root.name, async () => {
      const { files, partial } = await filesFromEntry(root);
      return readFiles(root.name, files, partial);
    });
  });

  const showSprint = ({ name }: Loaded, plan: CheckedPlan, by: string): void => {
    runs += 1;
    const figure = template.cloneNode(true) as HTMLElement;
    freshIds(figure, `run${runs}`);
    const announced = figure.querySelector("[data-sprint-status]");
    if (announced) announced.textContent = "";
    const heading = make("h3", `A sprint for ${name}`);
    heading.id = `wi-sprint-title-${runs}`;
    heading.tabIndex = -1;
    figure.setAttribute("aria-labelledby", heading.id);
    figure.querySelector("[data-sprint-steps]")?.replaceChildren(...plan.steps.map(stepItem));
    const last = plan.steps.at(-1);
    fillBoard(figure, plan.goals, ({ id }) => last?.goals.get(id) ?? "backlog");
    const caption = figure.querySelector("figcaption");
    if (caption) {
      caption.textContent = `${by} No agent ran, no code was written, and your project is unchanged.`;
    }
    result.replaceChildren(heading, figure);
    result.hidden = false;
    mountSprint(figure);
    goTo(heading);
  };

  const scripted = (now: Loaded, reason: string): void => {
    const plan = checkPlan(scriptedPlan(projectFacts(now.project.paths), now.languages));
    if (plan) showSprint(now, plan, `${reason === "" ? "" : `${reason} `}This demo sprint follows a script built from what was found in the project.`);
  };

  const modelled = async (now: Loaded): Promise<void> => {
    if (running || !verification) return;
    const mine = turn;
    running = true;
    run.disabled = script.disabled = true;
    say(runStatus, "The Orchestrator is planning the sprint. If the check above asks for something, do that first.", "wait");
    const token = await verification.take();
    const answer = token === undefined || token === "" ? { why: "check" as const } : await runWithModel(now.snapshot, token);
    running = false;
    run.disabled = script.disabled = false;
    if (mine !== turn) {
      say(runStatus, "");
      return;
    }
    if ("why" in answer) {
      say(runStatus, `${WHY[answer.why]} A scripted sprint is below instead.`, "error");
      scripted(now, WHY[answer.why]);
      return;
    }
    const { refused } = answer.plan;
    say(runStatus, "The sprint is ready below.", "ok");
    showSprint(now, answer.plan, `A model planned this demo sprint as the Orchestrator. The board checked every move${refused === 0 ? "" : ` and refused ${plural(refused, "that breaks its rules", "that break its rules")}`}.`);
  };

  if (WHATIF_API === "") {
    notice.textContent = "No model is connected yet, so the sprint follows a script built from what was found. Nothing leaves your browser.";
  } else {
    notice.textContent = "Run the sprint sends some file names and a few short texts from the project to a model on Cloudflare Workers AI. Files that may hold secrets are left out, and any keys, passwords and email addresses it recognises are removed. This site keeps none of it. For a private project, use the script instead: it sends nothing.";
    sent.hidden = check.hidden = script.hidden = false;
  }
  run.addEventListener("click", () => {
    if (!loaded) return;
    if (WHATIF_API === "") scripted(loaded, "");
    else void modelled(loaded);
  });
  script.addEventListener("click", () => {
    if (!loaded || running) return;
    say(runStatus, "");
    scripted(loaded, "");
  });
  body.hidden = false;
}

const section = document.querySelector<HTMLElement>("[data-what-if]");
if (section) start(section);
