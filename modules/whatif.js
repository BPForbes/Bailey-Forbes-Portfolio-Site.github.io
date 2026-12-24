import { prefersReducedMotion } from "./display.js";
import { icon } from "./icons.js";
import { mountSprint } from "./sprint.js";
import { MAX_NAME, detectLanguages, plainText, projectFacts } from "./whatif-project.js";
import { ReadError, filesFromEntry, filesFromInput, parseRepoLink, readFolder, readRepo } from "./whatif-source.js";
import { checkPlan, scriptedPlan } from "./whatif-sprint.js";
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
function goTo(heading) {
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
function start(section2) {
  const find = (name) => section2.querySelector(`[data-wi-${name}]`);
  const figure = section2.querySelector("[data-sprint]");
  const caption = figure?.querySelector("figcaption");
  const player = figure ? mountSprint(figure) : void 0;
  const drop = find("drop");
  const form = find("link");
  const url = section2.querySelector("#wi-url");
  const folder = find("folder");
  const choose = find("choose");
  const status = find("status");
  const title = find("title");
  const sample = find("sample");
  const setup = find("setup");
  const setupTitle = find("setup-title");
  const factList = find("facts");
  if (!player || !caption || !drop || !form || !url || !folder || !choose || !status || !title || !sample || !setup || !setupTitle || !factList) return;
  const sampleTitle = title.textContent ?? "";
  const sampleCaption = Array.from(caption.childNodes);
  let reading = 0;
  const busy = (on) => {
    for (const button of [form.querySelector("button"), choose]) if (button) button.disabled = on;
  };
  const row = (term, ...details) => {
    const detail = make("dd");
    detail.append(...details);
    factList.append(make("dt", term), detail);
  };
  const showSetup = (name, project, languages, goals) => {
    const [main] = languages;
    setupTitle.textContent = `How the tool sets up ${name}: ${plural(project.paths.length, "file")}${main ? `, ${main.name}${languages.length > 1 ? ` and ${languages.length - 1} more` : ""}` : ""}`;
    factList.replaceChildren();
    row("Files", [
      `${plural(project.paths.length, "file")} found${project.partial ? " in the first part of a large project" : ""}. Loading read only their names.`,
      project.secrets > 0 ? `${plural(project.secrets, "file")} that may hold secrets ${project.secrets === 1 ? "is" : "are"} left out and never opened.` : ""
    ].join(" ").trim());
    const shown = languages.slice(0, 5).map((each) => each.name);
    const more = languages.length - shown.length;
    row("Languages", shown.length === 0 ? "None that the tool has setup data for. The Researcher would ask you how it is built." : `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}.`);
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
    setup.open = false;
    setup.hidden = false;
  };
  const showProject = (project) => {
    const languages = detectLanguages(project.paths);
    const name = plainText(project.name, MAX_NAME) || "this project";
    const plan = checkPlan(scriptedPlan(projectFacts(project.paths), languages));
    showSetup(name, project, languages, plan.goals);
    player.load(plan.goals, plan.steps);
    title.textContent = `A sprint for ${name}`;
    caption.textContent = "This sprint follows a script built from the project\u2019s file names. No agent ran, no code was written, and your project is unchanged.";
    sample.hidden = false;
    goTo(title);
  };
  sample.addEventListener("click", () => {
    reading += 1;
    busy(false);
    say(status, "");
    setup.hidden = sample.hidden = true;
    title.textContent = sampleTitle;
    caption.replaceChildren(...sampleCaption);
    player.reset();
    goTo(title);
  });
  const read = async (what, open) => {
    const mine = ++reading;
    busy(true);
    say(status, `Reading ${what}\u2026`, "wait");
    try {
      const project = await open();
      if (mine !== reading) return;
      say(status, `Read. The board now shows ${plainText(project.name, MAX_NAME) || "your project"}.`, "ok");
      busy(false);
      showProject(project);
    } catch (error) {
      if (mine !== reading) return;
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
    const { name, paths } = filesFromInput(Array.from(folder.files ?? []));
    folder.value = "";
    if (paths.length > 0) void read(name, () => readFolder(name, paths));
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
      const { paths, partial } = await filesFromEntry(root);
      return readFolder(root.name, paths, partial);
    });
  });
  drop.hidden = false;
}
const section = document.querySelector("#sprint");
if (section) start(section);
