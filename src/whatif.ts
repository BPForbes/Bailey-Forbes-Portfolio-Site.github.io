/**
 * "What if it ran your project?": the DevOps team page's one board, switched
 * from its sample sprint to a visitor's project.
 *
 * A link or a folder is read in the browser and changes nothing there
 * (src/whatif-source.ts). Loading one plays a scripted sprint built from its file
 * names. A visitor whose computer can run a model may then ask for a code change.
 * The model is fetched only when they press for it and runs in their browser
 * (src/whatif-model.ts); it sets the goal, writes the change and reviews it while
 * the board plays, and the before and after appear under the board. The change is
 * made on a copy in this page's memory and nothing runs it. Without a model the
 * page says that changes are not available instead of making one up.
 *
 * Every word from a project or a model is put in with `textContent`.
 */
import { folder as fakeFolder, probe, standIn, standing } from "./whatif-standin.js";
import { prefersReducedMotion } from "./display.js";
import { icon } from "./icons.js";
import { mountSprint } from "./sprint.js";
import { MAX_REQUEST, asPatch, changeFile, choosePieces, rankPaths, readRewrite, type FileChange, type Piece } from "./whatif-change.js";
import { MODELS, Stopped, createModel, graphics, room, whyFailed } from "./whatif-model.js";
import { MAX_NAME, detectLanguages, plainText, projectFacts, type DetectedLanguage, type ProjectFacts } from "./whatif-project.js";
import { ReadError, filesFromEntry, filesFromInput, parseRepoLink, readFiles, readRepo, type Project } from "./whatif-source.js";
import { UNTIL_REVIEWED, UNTIL_WRITTEN, checkPlan, requestPlan, scriptedPlan, type RequestRun } from "./whatif-sprint.js";
import { codePrompt, goalPrompt, readGoal, readQuestion, reviewPrompt } from "./whatif-team.js";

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
  readonly facts: ProjectFacts;
}

const linesOf = ({ start, lines }: Piece): string => `lines ${start} to ${start + lines.length - 1}`;

/** Which model this browser already holds, so that its button can say so. Kept on this device only. */
const KEPT = "whatif-model";
const kept = {
  read: (): string => { try { return localStorage.getItem(KEPT) ?? ""; } catch { return ""; } },
  write: (id: string): void => { try { if (id === "") localStorage.removeItem(KEPT); else localStorage.setItem(KEPT, id); } catch { /* private window */ } },
};

async function copy(button: HTMLButtonElement, text: string): Promise<void> {
  const label = button.dataset.label ?? button.textContent ?? "";
  button.dataset.label = label;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copying is blocked, select the text";
  }
  window.setTimeout(() => { button.textContent = label; }, 2500);
}

function copyButton(label: string, text: () => string): HTMLElement {
  const button = make("button", label, "btn btn-ghost") as HTMLButtonElement;
  button.type = "button";
  // Its new label is the only sign that it worked, so it is announced.
  button.setAttribute("aria-live", "polite");
  button.addEventListener("click", () => void copy(button, text()));
  return button;
}

const KIND = { same: "", old: "Before: ", new: "After: " } as const;
const SIGN = { same: " ", old: "−", new: "+" } as const;

function fileView(file: FileChange): HTMLElement {
  const box = make("div", undefined, "wi-file");
  const heading = make("h4");
  heading.append(make("code", file.path));
  const count = make("p", `${plural(file.removed, "line")} taken out, ${file.added} put in.`, "source-note");
  const code = make("pre", undefined, "wi-diff");
  code.tabIndex = 0;
  code.setAttribute("role", "region");
  code.setAttribute("aria-label", `${file.path}, before and after`);
  file.hunks.forEach(({ before, rows }, at) => {
    if (at > 0 || before > 1) code.append(make("span", `Line ${before}`, "wi-gap"));
    for (const { kind, text } of rows) {
      const line = make("span", undefined, "wi-line");
      line.dataset.kind = kind;
      const sign = make("span", SIGN[kind], "wi-sign");
      sign.setAttribute("aria-hidden", "true");
      if (KIND[kind] !== "") line.append(make("span", KIND[kind], "visually-hidden"));
      line.append(sign, `${text}\n`);
      code.append(line);
    }
  });
  const actions = make("div", undefined, "wi-actions");
  actions.append(copyButton("Copy the whole new file", () => file.after));
  box.append(heading, count, code, actions);
  return box;
}

function changeView(files: readonly FileChange[], question: string): HTMLElement[] {
  const warning = make("p", "A small model wrote this in your browser, and nobody has run or tested it. It can be wrong. The checks on the board are part of the demo.", "note");
  const heading = make("h3", "The change, before and after");
  heading.tabIndex = -1;
  const parts = [heading, warning];
  if (question !== "") {
    const asks = make("p");
    asks.append(make("strong", "The Reviewer asks: "), question);
    parts.push(asks);
  }
  const all = make("div", undefined, "wi-actions");
  all.append(copyButton("Copy it as a patch", () => asPatch(files)));
  return [...parts, ...files.map(fileView), all];
}

function start(section: HTMLElement): void {
  const find = <T extends HTMLElement>(name: string): T | null => section.querySelector<T>(`[data-wi-${name}]`);
  const figure = section.querySelector<HTMLElement>("[data-sprint]");
  const caption = figure?.querySelector("figcaption");
  const player = figure ? mountSprint(figure) : undefined;
  const drop = find("drop");
  const form = find<HTMLFormElement>("link");
  const url = section.querySelector<HTMLInputElement>("#wi-url");
  const folder = find<HTMLInputElement>("folder");
  const choose = find<HTMLButtonElement>("choose");
  const status = find("status");
  const title = find("title");
  const sample = find<HTMLButtonElement>("sample");
  const see = find<HTMLButtonElement>("see");
  const setup = find<HTMLDetailsElement>("setup");
  const setupTitle = find("setup-title");
  const factList = find("facts");
  const changeForm = find<HTMLFormElement>("change");
  const ask = find("ask");
  const wanted = section.querySelector<HTMLTextAreaElement>("#wi-request");
  const notice = find("notice");
  const modelBox = find("model");
  const size = find<HTMLSelectElement>("size");
  const get = find<HTMLButtonElement>("get");
  const remove = find<HTMLButtonElement>("remove");
  const progress = find("progress");
  const bar = progress?.querySelector("progress");
  const barText = progress?.querySelector("span");
  const send = find<HTMLButtonElement>("send");
  const stop = find<HTMLButtonElement>("stop");
  const preview = find<HTMLButtonElement>("preview");
  const changeStatus = find("change-status");
  const given = find<HTMLDetailsElement>("given");
  const givenTitle = find("given-title");
  const givenText = find("given-text");
  const result = find("result");
  if (!player || !caption || !drop || !form || !url || !folder || !choose || !status || !title || !sample || !see || !setup || !setupTitle || !factList
    || !changeForm || !ask || !wanted || !notice || !modelBox || !size || !get || !remove || !progress || !bar || !barText || !send || !stop || !preview || !changeStatus
    || !given || !givenTitle || !givenText || !result) return;

  const sampleTitle = title.textContent ?? "";
  const sampleCaption = Array.from(caption.childNodes);
  let loaded: Loaded | undefined;
  // Only the newest reading, and the newest request about what it loaded, may change the page.
  let reading = 0;
  let asked = 0;
  const model = standing === "yes" ? createModel(standIn) : createModel();
  if (standing) say(status, "TEST PAGE: the model's answers here are stand-ins, not a real model.", "error");
  if (standing === "fetch") void probe((text) => say(status, text, "error"));
  if (standing === "folder") void fakeFolder(drop).catch((e: unknown) => say(status, `folder test failed: ${String(e)}`, "error"));
  let kind: "f16" | "f32" | undefined;
  /** The model that is ready to be asked. */
  let ready: (typeof MODELS)[number] | undefined;
  let doing: "idle" | "loading" | "writing" = "idle";

  const busy = (on: boolean): void => {
    for (const button of [form.querySelector("button"), choose]) if (button) button.disabled = on;
  };
  const chosen = (): (typeof MODELS)[number] | undefined => MODELS.find(({ id }) => id === size.value);

  /** Every control of the form, as things stand. */
  const settle = (state: typeof doing = "idle"): void => {
    const idle = state === "idle";
    const pick = chosen();
    doing = state;
    size.disabled = get.disabled = remove.disabled = preview.disabled = !idle;
    send.hidden = ready === undefined;
    send.disabled = !idle;
    stop.hidden = idle;
    progress.hidden = state !== "loading";
    get.hidden = pick !== undefined && ready === pick;
    get.textContent = pick === undefined ? "" : kept.read() === pick.id ? "Start the model" : `Download the model (${pick.download} GB)`;
    remove.hidden = kept.read() === "";
  };

  /** The change form and what came of it, cleared for another project or for the sample. */
  const clear = (): void => {
    asked += 1;
    // A model in the middle of an answer is stopped; one that is ready stays ready, and a download carries on.
    if (doing === "writing") {
      model.stop();
      ready = undefined;
    }
    if (doing !== "loading") {
      settle();
      say(changeStatus, "");
    }
    wanted.value = "";
    wanted.removeAttribute("aria-invalid");
    given.hidden = result.hidden = see.hidden = true;
    result.replaceChildren();
  };

  const row = (term: string, ...details: (string | HTMLElement)[]): void => {
    const detail = make("dd");
    detail.append(...details);
    factList.append(make("dt", term), detail);
  };

  const showSetup = ({ project, languages, name }: Loaded): void => {
    const [main] = languages;
    setupTitle.textContent = `How the tool sets up ${name}: ${plural(project.paths.length, "file")}${main ? `, ${main.name}${languages.length > 1 ? ` and ${languages.length - 1} more` : ""}` : ""}`;
    factList.replaceChildren();
    row("Files", [
      `${plural(project.paths.length, "file")} found${project.partial ? " in the first part of a large project" : ""}. Loading read only their names.`,
      project.secrets > 0 ? `${plural(project.secrets, "file")} that may hold secrets ${project.secrets === 1 ? "is" : "are"} left out and never opened.` : "",
    ].join(" ").trim());
    const shown = languages.slice(0, 5).map((each) => each.name);
    const more = languages.length - shown.length;
    row("Languages", shown.length === 0
      ? "None that the tool has setup data for. The Researcher would ask you how it is built."
      : `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}.`);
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
    const goals = make("ul", undefined, "wi-goals");
    for (const goal of scriptedPlan(projectFacts(project.paths), languages).goals) {
      const item = make("li");
      item.append(make("strong", goal.title), ` Done when: ${goal.done}`);
      goals.append(item);
    }
    row("First goals", goals);
    setup.open = false;
    setup.hidden = false;
  };

  const showProject = (project: Project): void => {
    const languages = detectLanguages(project.paths);
    const next: Loaded = { name: plainText(project.name, MAX_NAME) || "this project", project, languages, facts: projectFacts(project.paths) };
    loaded = next;
    clear();
    showSetup(next);
    const plan = checkPlan(scriptedPlan(next.facts, languages));
    player.load(plan.goals, plan.steps);
    title.textContent = `A sprint for ${next.name}`;
    caption.textContent = "This sprint follows a script built from the project’s file names. No agent ran, no code was written, and your project is unchanged.";
    sample.hidden = false;
    ask.textContent = `What should change in ${next.name}?`;
    changeForm.hidden = false;
    goTo(title);
  };

  sample.addEventListener("click", () => {
    reading += 1;
    loaded = undefined;
    busy(false);
    clear();
    say(status, "");
    setup.hidden = changeForm.hidden = sample.hidden = true;
    title.textContent = sampleTitle;
    caption.replaceChildren(...sampleCaption);
    player.reset();
    goTo(title);
  });

  const read = async (what: string, open: () => Project | Promise<Project>): Promise<void> => {
    const mine = ++reading;
    busy(true);
    say(status, `Reading ${what}…`, "wait");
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

  /** The parts of the project the request is about; undefined when nothing was asked. */
  const prepare = async ({ project }: Loaded, files: number): Promise<Piece[] | undefined> => {
    if (wanted.value.trim() === "") {
      wanted.setAttribute("aria-invalid", "true");
      say(changeStatus, "Say what should change first.", "error");
      wanted.focus();
      return undefined;
    }
    wanted.removeAttribute("aria-invalid");
    say(changeStatus, "Finding the code your request is about…", "wait");
    const opened = await Promise.all(rankPaths(wanted.value, project.paths, project.opens)
      .map(async (path) => ({ path, text: await project.read(path) })));
    return choosePieces(wanted.value, opened, files);
  };

  const showGiven = (pieces: readonly Piece[]): void => {
    givenTitle.textContent = `What the model ${ready ? "gets" : "would get"}: ${pieces.map((piece) => `${piece.path}, ${linesOf(piece)}`).join("; ")}`;
    givenText.textContent = pieces.map((piece) => `--- ${piece.path}, ${linesOf(piece)} ---\n${piece.lines.join("\n")}`).join("\n\n");
    given.hidden = false;
  };
  const NOTHING_FITS = "No file here fits that request. Name the file it is about, and try again.";

  preview.addEventListener("click", () => void (async () => {
    const now = loaded;
    if (!now) return;
    const mine = ++asked;
    preview.disabled = true;
    const pieces = await prepare(now, (ready ?? chosen() ?? MODELS[0])?.files ?? 1);
    if (mine !== asked) return;
    preview.disabled = false;
    if (!pieces) return;
    if (pieces.length === 0) return say(changeStatus, NOTHING_FITS, "error");
    say(changeStatus, "Found by your words. If it is the wrong place, name the file in your request.", "ok");
    showGiven(pieces);
  })());

  get.addEventListener("click", () => void (async () => {
    const pick = chosen();
    if (!pick || kind === undefined) return;
    settle("loading");
    const show = (share: number): void => {
      bar.value = share;
      barText.textContent = `${Math.round(share * 100)}%`;
    };
    show(0);
    const free = await room();
    if (kept.read() !== pick.id && free !== undefined && free < pick.download) {
      settle();
      say(changeStatus, `This browser has room for ${free.toFixed(1)} GB, and that model needs ${pick.download} GB. A private window has less room than an ordinary one.`, "error");
      return;
    }
    say(changeStatus, kept.read() === pick.id ? "Starting the model…" : "Downloading the model. The board above still works.", "wait");
    try {
      await model.load(pick[kind], show);
      ready = pick;
      kept.write(pick.id);
      settle();
      say(changeStatus, "The model is ready. Say what should change, and it writes that.", "ok");
    } catch (error) {
      ready = undefined;
      settle();
      if (error instanceof Stopped) say(changeStatus, "Stopped. What already came is kept, so starting again carries on from there.");
      else {
        model.stop();
        say(changeStatus, whyFailed(error), "error");
      }
    }
  })());

  remove.addEventListener("click", () => void (async () => {
    settle("loading");
    progress.hidden = true;
    try {
      await model.remove();
      ready = undefined;
      kept.write("");
      say(changeStatus, "The download is gone from this browser.", "ok");
    } catch {
      say(changeStatus, "The download could not be removed here. Clearing this site’s data in your browser’s settings removes it.", "error");
    }
    settle();
    size.focus();
  })());

  see.addEventListener("click", () => {
    const heading = result.querySelector("h3");
    if (heading) goTo(heading);
  });
  stop.addEventListener("click", () => model.stop());
  size.addEventListener("change", () => settle());

  changeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const now = loaded;
    const using = ready;
    if (!now || !using || doing !== "idle") return;
    void (async () => {
      const mine = ++asked;
      const request = plainText(wanted.value, MAX_REQUEST);
      settle("writing");
      const pieces = await prepare(now, using.files);
      if (mine !== asked) return;
      if (!pieces || pieces.length === 0) {
        if (pieces) say(changeStatus, NOTHING_FITS, "error");
        return settle();
      }
      showGiven(pieces);
      result.hidden = see.hidden = true;

      let held = 0;
      /** Show the request's sprint up to a step, or to its end, and hold there. */
      const play = (run: RequestRun, until?: number): void => {
        const { goals, steps } = checkPlan(requestPlan(now.facts, now.languages, run));
        const more = until !== undefined;
        if (held === 0) player.load(goals, steps.slice(0, until), more);
        else player.extend(steps.slice(held, until), more);
        held = until ?? steps.length;
      };
      /** End the sprint where it stands, with the reason. */
      const giveUp = (run: RequestRun | undefined, why: string, tone?: Tone): void => {
        if (run && held > 0) {
          const last = checkPlan(requestPlan(now.facts, now.languages, run)).steps[held - 1];
          if (last) player.extend([{ ...last, title: "No change this time", note: why }]);
        }
        settle();
        say(changeStatus, why, tone);
      };

      let run: RequestRun | undefined;
      try {
        say(changeStatus, "The model is making your request a goal for the board…", "wait");
        const goal = readGoal(await model.ask(goalPrompt(request, now.name, pieces)), request);
        if (mine !== asked) return;
        run = { goal, files: pieces.map(({ path }) => path) };
        play(run, UNTIL_WRITTEN);
        title.textContent = `Your change to ${now.name}`;
        caption.textContent = "The model sets the goal, writes the change and asks the Reviewer’s question, all in your browser. The other steps are told, not done: no test or scan runs on the code, and your project is unchanged.";
        goTo(title);

        const files: FileChange[] = [];
        const problems = new Set<string>();
        for (const [at, piece] of pieces.entries()) {
          const where = pieces.length === 1 ? piece.path : `${piece.path}, file ${at + 1} of ${pieces.length}`;
          say(changeStatus, `The model is writing the change in ${where}…`, "wait");
          const rewrite = readRewrite(await model.ask(codePrompt(request, piece)), piece);
          if (mine !== asked) return;
          if (typeof rewrite === "string") problems.add(rewrite);
          else files.push(changeFile(piece, rewrite));
        }
        if (files.length === 0) {
          return giveUp(run, problems.has("cut") ? "The model’s answer was too long and got cut off, so it is not shown. Ask for something smaller."
            : problems.has("same") ? "The model gave the code back unchanged. Say more exactly what should be different, or name the file."
            : "The model’s answer was not a usable edit of that code, so it is not shown. Ask again in other words, or for something smaller.", "error");
        }

        play(run, UNTIL_REVIEWED);
        result.replaceChildren(...changeView(files, ""));
        result.hidden = see.hidden = false;
        say(changeStatus, "The change is below. The model is reading it again as the Reviewer…", "wait");
        const question = readQuestion(await model.ask(reviewPrompt(request, files)));
        if (mine !== asked) return;
        play({ ...run, question });
        result.replaceChildren(...changeView(files, question));
        settle();
        say(changeStatus, "The change is ready below.", "ok");
      } catch (error) {
        if (mine !== asked) return;
        // Stopping the model ends it, so it has to be started again. Its download is still here.
        ready = undefined;
        model.stop();
        giveUp(run, error instanceof Stopped ? "Stopped. Start the model again to ask for something else." : whyFailed(error), error instanceof Stopped ? undefined : "error");
      }
    })();
  });

  for (const { id, label, download, memory } of MODELS) {
    const option = make("option", `${label} (${download} GB, for ${memory} GB of graphics memory)`) as HTMLOptionElement;
    option.value = id;
    size.append(option);
  }
  if (MODELS.some(({ id }) => id === kept.read())) size.value = kept.read();
  settle();
  void graphics().then((found) => {
    found = standing ? "f16" : found;
    kind = found;
    modelBox.hidden = found === undefined;
    notice.textContent = found === undefined
      ? "Code changes aren’t available in this browser, because they need a model that runs on your own graphics card and this browser can’t start one. Try a recent Chrome or Edge on a computer. You can still see which code a request would change."
      : "A model writes the change in this browser, on your own graphics card. Your code and your request stay on your computer. The model itself comes from Hugging Face, and the code that runs it from GitHub, only when you press the button. The change is made on a copy and shown here, never written to your project.";
  });
  drop.hidden = false;
}

const section = document.querySelector<HTMLElement>("#sprint");
if (section) start(section);
