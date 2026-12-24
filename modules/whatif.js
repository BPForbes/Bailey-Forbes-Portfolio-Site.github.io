import { prefersReducedMotion } from "./display.js";
import { icon } from "./icons.js";
import { mountSprint } from "./sprint.js";
import { createVerification, loadTurnstile } from "./turnstile.js";
import { WHATIF_ACTION, WHATIF_API, runWithModel } from "./whatif-api.js";
import { buildSnapshot, detectLanguages, plainText, projectFacts, LIMITS } from "./whatif-project.js";
import { ReadError, filesFromEntry, filesFromInput, parseRepoLink, readFiles, readRepo } from "./whatif-source.js";
import { checkPlan, scriptedPlan, starterGoals } from "./whatif-sprint.js";
const TONE_ICON = { wait: "circle-notch", ok: "circle-check", error: "circle-exclamation" };
function make(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== void 0) el.textContent = text;
  if (className !== void 0) el.className = className;
  return el;
}
function say(line, text, tone) {
  if (tone === void 0) {
    line.textContent = text;
    delete line.dataset.tone;
    return;
  }
  line.innerHTML = icon(TONE_ICON[tone]);
  line.append(make("span", text));
  line.dataset.tone = tone;
}
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const WHY = {
  "used-up": "Today\u2019s free model runs are used up. They start again at midnight UTC.",
  "slow-down": "That is a lot of runs in a short time, so the model is resting. Try it again in a minute.",
  check: "The human check did not go through, so the model was not asked.",
  failed: "The model did not give a usable plan this time."
};
function goTo(heading) {
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
function load(project) {
  const languages = detectLanguages(project.paths);
  return {
    name: plainText(project.name, LIMITS.name) || "this project",
    project,
    languages,
    goals: starterGoals(projectFacts(project.paths), languages),
    snapshot: buildSnapshot(project.name, project.paths, project.texts)
  };
}
function snapshotText({ name, fileCount, paths, texts }) {
  return [
    `Project: ${name}`,
    `Files: ${fileCount}`,
    "",
    ...paths,
    ...texts.flatMap(({ path, text }) => ["", `--- ${path} ---`, text])
  ].join("\n");
}
function freshIds(root, suffix) {
  root.querySelectorAll("[id]").forEach((el) => {
    const was = el.id;
    el.id = `${was}-${suffix}`;
    root.querySelectorAll(`[aria-labelledby="${was}"]`).forEach((user) => user.setAttribute("aria-labelledby", el.id));
  });
}
function fillBoard(board, goals, at) {
  board.querySelectorAll("[data-goal]").forEach((card) => card.remove());
  for (const goal of goals) {
    const card = make("li", goal.title, "board-card");
    card.dataset.goal = goal.id;
    board.querySelector(`[data-board-state="${at(goal)}"] [data-board-cards]`)?.append(card);
  }
}
function stepItem(step) {
  const item = make("li");
  item.dataset.stop = step.stop;
  item.dataset.day = String(step.day);
  item.dataset.goals = [...step.goals].map(([id, state]) => `${id}:${state}`).join(" ");
  item.toggleAttribute("data-sent-back", step.sentBack);
  item.append(make("strong", step.title), " ", make("span", step.note));
  return item;
}
function start(section2) {
  const find = (name) => section2.querySelector(`[data-wi-${name}]`);
  const template = document.querySelector("#sprint [data-sprint]")?.cloneNode(true);
  const body = find("body");
  const form = find("link");
  const url = section2.querySelector("#wi-url");
  const drop = find("drop");
  const folder = find("folder");
  const choose = find("choose");
  const status = find("status");
  const setup = find("setup");
  const title = find("setup-title");
  const facts = find("facts");
  const boardBox = find("board");
  const notice = find("notice");
  const sent = find("sent");
  const sentText = find("sent-text");
  const check = find("check");
  const run = find("run");
  const script = find("script");
  const runStatus = find("run-status");
  const result = find("result");
  if (!template || !body || !form || !url || !drop || !folder || !choose || !status || !setup || !title || !facts || !boardBox || !notice || !sent || !sentText || !check || !run || !script || !runStatus || !result) return;
  let loaded;
  let turn = 0;
  let runs = 0;
  let verification;
  let running = false;
  const busy = (on) => {
    for (const button of [form.querySelector("button"), choose]) if (button) button.disabled = on;
  };
  const row = (term, ...details) => {
    const detail = make("dd");
    detail.append(...details);
    facts.append(make("dt", term), detail);
  };
  const showSetup = (next) => {
    const { project, languages, goals, name } = next;
    loaded = next;
    title.textContent = `The setup for ${name}`;
    facts.replaceChildren();
    row("Files", [
      `${plural(project.paths.length, "file")} found${project.partial ? " in the first part of a large project" : ""}.`,
      "The page reads their names, the README and up to four manifests.",
      project.secrets > 0 ? `${plural(project.secrets, "file")} that may hold secrets ${project.secrets === 1 ? "was" : "were"} left out, unopened.` : ""
    ].join(" ").trim());
    const shown = languages.slice(0, 5).map((each) => each.name);
    const more = languages.length - shown.length;
    row("Languages", shown.length === 0 ? "None that the tool has setup data for. The Researcher would ask you how it is built." : `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}.`);
    const [main] = languages;
    if (main) {
      const checks = make("ul", void 0, "wi-checks");
      for (const each of main.checks.slice(0, 5)) {
        const item = make("li");
        item.append(make("code", each));
        checks.append(item);
      }
      row(`The tool\u2019s checks for ${main.name}`, checks);
    }
    row("Team", "Twelve roles, routed by an Orchestrator that never codes. Another team reviews each change.");
    const list = make("ul", void 0, "wi-goals");
    for (const goal of goals) {
      const item = make("li");
      item.append(make("strong", goal.title), ` Done when: ${goal.done}`);
      list.append(item);
    }
    row("First goals", list);
    const board = template.querySelector(".board")?.cloneNode(true);
    if (board) {
      freshIds(board, "setup");
      fillBoard(board, goals, () => "backlog");
      board.setAttribute("aria-label", `Goal board for ${name}`);
      const wrap = make("div", void 0, "sprint");
      wrap.append(board);
      boardBox.replaceChildren(wrap);
    }
    sentText.textContent = snapshotText(next.snapshot);
    result.hidden = true;
    result.replaceChildren();
    say(runStatus, "");
    setup.hidden = false;
    if (WHATIF_API !== "") verification ??= createVerification(loadTurnstile(), check, WHATIF_ACTION);
    goTo(title);
  };
  const read = async (what, reading) => {
    const mine = ++turn;
    busy(true);
    say(status, `Reading ${what}\u2026`, "wait");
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
    const problem = url.value.trim() === "" ? "Paste a link to a public repository first." : ref === void 0 ? "That does not look like a link to a repository. Try one like https://github.com/owner/project." : ref === "unsupported" ? "This page can read GitHub, GitLab.com and Bitbucket. For another host, clone the project and use its folder." : void 0;
    if (problem !== void 0 || ref === void 0 || ref === "unsupported") {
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
    if (files.length > 0) void read(name, () => readFiles(name, files));
    else say(status, "No folder came through. This browser may not be able to choose one, so try a link instead.", "error");
  });
  let over = 0;
  const hover = (by) => {
    over = by === 0 ? 0 : Math.max(0, over + by);
    drop.toggleAttribute("data-over", over > 0);
  };
  const holdsFiles = (event) => event.dataTransfer?.types.includes("Files") ?? false;
  drop.addEventListener("dragenter", (event) => {
    if (holdsFiles(event)) {
      event.preventDefault();
      hover(1);
    }
  });
  drop.addEventListener("dragleave", (event) => {
    if (holdsFiles(event)) hover(-1);
  });
  drop.addEventListener("dragover", (event) => {
    if (holdsFiles(event)) event.preventDefault();
  });
  drop.addEventListener("drop", (event) => {
    if (!holdsFiles(event)) return;
    event.preventDefault();
    hover(0);
    if (choose.disabled) return;
    const entries = Array.from(event.dataTransfer?.items ?? [], (item) => item.webkitGetAsEntry?.() ?? null);
    const root = entries.find((entry) => entry?.isDirectory ?? false);
    if (!root) {
      say(status, "That is not a folder. Drop the project\u2019s whole folder, or choose it with the button.", "error");
      return;
    }
    void read(root.name, async () => {
      const { files, partial } = await filesFromEntry(root);
      return readFiles(root.name, files, partial);
    });
  });
  const showSprint = ({ name }, plan, by) => {
    runs += 1;
    const figure = template.cloneNode(true);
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
  const scripted = (now, reason) => {
    const plan = checkPlan(scriptedPlan(projectFacts(now.project.paths), now.languages));
    if (plan) showSprint(now, plan, `${reason === "" ? "" : `${reason} `}This demo sprint follows a script built from what was found in the project.`);
  };
  const modelled = async (now) => {
    if (running || !verification) return;
    const mine = turn;
    running = true;
    run.disabled = script.disabled = true;
    say(runStatus, "The Orchestrator is planning the sprint. If the check above asks for something, do that first.", "wait");
    const token = await verification.take();
    const answer = token === void 0 || token === "" ? { why: "check" } : await runWithModel(now.snapshot, token);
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
const section = document.querySelector("[data-what-if]");
if (section) start(section);
export {
  snapshotText
};
