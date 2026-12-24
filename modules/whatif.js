import { folder as fakeFolder, probe, standIn, standing } from "./whatif-standin.js";
import { prefersReducedMotion } from "./display.js";
import { icon } from "./icons.js";
import { mountSprint } from "./sprint.js";
import { MAX_REQUEST, asPatch, changeFile, choosePieces, rankPaths, readRewrite } from "./whatif-change.js";
import { MODELS, Stopped, createModel, graphics, room, whyFailed } from "./whatif-model.js";
import { MAX_NAME, detectLanguages, plainText, projectFacts } from "./whatif-project.js";
import { ReadError, filesFromEntry, filesFromInput, parseRepoLink, readFiles, readRepo } from "./whatif-source.js";
import { UNTIL_REVIEWED, UNTIL_WRITTEN, checkPlan, requestPlan, scriptedPlan } from "./whatif-sprint.js";
import { codePrompt, goalPrompt, readGoal, readQuestion, reviewPrompt } from "./whatif-team.js";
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
const linesOf = ({ start: start2, lines }) => `lines ${start2} to ${start2 + lines.length - 1}`;
const KEPT = "whatif-model";
const kept = {
  read: () => {
    try {
      return localStorage.getItem(KEPT) ?? "";
    } catch {
      return "";
    }
  },
  write: (id) => {
    try {
      if (id === "") localStorage.removeItem(KEPT);
      else localStorage.setItem(KEPT, id);
    } catch {
    }
  }
};
async function copy(button, text) {
  const label = button.dataset.label ?? button.textContent ?? "";
  button.dataset.label = label;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copying is blocked, select the text";
  }
  window.setTimeout(() => {
    button.textContent = label;
  }, 2500);
}
function copyButton(label, text) {
  const button = make("button", label, "btn btn-ghost");
  button.type = "button";
  button.setAttribute("aria-live", "polite");
  button.addEventListener("click", () => void copy(button, text()));
  return button;
}
const KIND = { same: "", old: "Before: ", new: "After: " };
const SIGN = { same: " ", old: "\u2212", new: "+" };
function fileView(file) {
  const box = make("div", void 0, "wi-file");
  const heading = make("h4");
  heading.append(make("code", file.path));
  const count = make("p", `${plural(file.removed, "line")} taken out, ${file.added} put in.`, "source-note");
  const code = make("pre", void 0, "wi-diff");
  code.tabIndex = 0;
  code.setAttribute("role", "region");
  code.setAttribute("aria-label", `${file.path}, before and after`);
  file.hunks.forEach(({ before, rows }, at) => {
    if (at > 0 || before > 1) code.append(make("span", `Line ${before}`, "wi-gap"));
    for (const { kind, text } of rows) {
      const line = make("span", void 0, "wi-line");
      line.dataset.kind = kind;
      const sign = make("span", SIGN[kind], "wi-sign");
      sign.setAttribute("aria-hidden", "true");
      if (KIND[kind] !== "") line.append(make("span", KIND[kind], "visually-hidden"));
      line.append(sign, `${text}
`);
      code.append(line);
    }
  });
  const actions = make("div", void 0, "wi-actions");
  actions.append(copyButton("Copy the whole new file", () => file.after));
  box.append(heading, count, code, actions);
  return box;
}
function changeView(files, question) {
  const warning = make("p", "A small model wrote this in your browser, and nobody has run or tested it. It can be wrong. The checks on the board are part of the demo.", "note");
  const heading = make("h3", "The change, before and after");
  heading.tabIndex = -1;
  const parts = [heading, warning];
  if (question !== "") {
    const asks = make("p");
    asks.append(make("strong", "The Reviewer asks: "), question);
    parts.push(asks);
  }
  const all = make("div", void 0, "wi-actions");
  all.append(copyButton("Copy it as a patch", () => asPatch(files)));
  return [...parts, ...files.map(fileView), all];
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
  const see = find("see");
  const setup = find("setup");
  const setupTitle = find("setup-title");
  const factList = find("facts");
  const changeForm = find("change");
  const ask = find("ask");
  const wanted = section2.querySelector("#wi-request");
  const notice = find("notice");
  const modelBox = find("model");
  const size = find("size");
  const get = find("get");
  const remove = find("remove");
  const progress = find("progress");
  const bar = progress?.querySelector("progress");
  const barText = progress?.querySelector("span");
  const send = find("send");
  const stop = find("stop");
  const preview = find("preview");
  const changeStatus = find("change-status");
  const given = find("given");
  const givenTitle = find("given-title");
  const givenText = find("given-text");
  const result = find("result");
  if (!player || !caption || !drop || !form || !url || !folder || !choose || !status || !title || !sample || !see || !setup || !setupTitle || !factList || !changeForm || !ask || !wanted || !notice || !modelBox || !size || !get || !remove || !progress || !bar || !barText || !send || !stop || !preview || !changeStatus || !given || !givenTitle || !givenText || !result) return;
  const sampleTitle = title.textContent ?? "";
  const sampleCaption = Array.from(caption.childNodes);
  let loaded;
  let reading = 0;
  let asked = 0;
  const model = standing === "yes" ? createModel(standIn) : createModel();
  if (standing) say(status, "TEST PAGE: the model's answers here are stand-ins, not a real model.", "error");
  if (standing === "fetch") void probe((text) => say(status, text, "error"));
  if (standing === "folder") void fakeFolder(drop).catch((e) => say(status, `folder test failed: ${String(e)}`, "error"));
  let kind;
  let ready;
  let doing = "idle";
  const busy = (on) => {
    for (const button of [form.querySelector("button"), choose]) if (button) button.disabled = on;
  };
  const chosen = () => MODELS.find(({ id }) => id === size.value);
  const settle = (state = "idle") => {
    const idle = state === "idle";
    const pick = chosen();
    doing = state;
    size.disabled = get.disabled = remove.disabled = preview.disabled = !idle;
    send.hidden = ready === void 0;
    send.disabled = !idle;
    stop.hidden = idle;
    progress.hidden = state !== "loading";
    get.hidden = pick !== void 0 && ready === pick;
    get.textContent = pick === void 0 ? "" : kept.read() === pick.id ? "Start the model" : `Download the model (${pick.download} GB)`;
    remove.hidden = kept.read() === "";
  };
  const clear = () => {
    asked += 1;
    if (doing === "writing") {
      model.stop();
      ready = void 0;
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
  const row = (term, ...details) => {
    const detail = make("dd");
    detail.append(...details);
    factList.append(make("dt", term), detail);
  };
  const showSetup = ({ project, languages, name }) => {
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
    const goals = make("ul", void 0, "wi-goals");
    for (const goal of scriptedPlan(projectFacts(project.paths), languages).goals) {
      const item = make("li");
      item.append(make("strong", goal.title), ` Done when: ${goal.done}`);
      goals.append(item);
    }
    row("First goals", goals);
    setup.open = false;
    setup.hidden = false;
  };
  const showProject = (project) => {
    const languages = detectLanguages(project.paths);
    const next = { name: plainText(project.name, MAX_NAME) || "this project", project, languages, facts: projectFacts(project.paths) };
    loaded = next;
    clear();
    showSetup(next);
    const plan = checkPlan(scriptedPlan(next.facts, languages));
    player.load(plan.goals, plan.steps);
    title.textContent = `A sprint for ${next.name}`;
    caption.textContent = "This sprint follows a script built from the project\u2019s file names. No agent ran, no code was written, and your project is unchanged.";
    sample.hidden = false;
    ask.textContent = `What should change in ${next.name}?`;
    changeForm.hidden = false;
    goTo(title);
  };
  sample.addEventListener("click", () => {
    reading += 1;
    loaded = void 0;
    busy(false);
    clear();
    say(status, "");
    setup.hidden = changeForm.hidden = sample.hidden = true;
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
  const prepare = async ({ project }, files) => {
    if (wanted.value.trim() === "") {
      wanted.setAttribute("aria-invalid", "true");
      say(changeStatus, "Say what should change first.", "error");
      wanted.focus();
      return void 0;
    }
    wanted.removeAttribute("aria-invalid");
    say(changeStatus, "Finding the code your request is about\u2026", "wait");
    const opened = await Promise.all(rankPaths(wanted.value, project.paths, project.opens).map(async (path) => ({ path, text: await project.read(path) })));
    return choosePieces(wanted.value, opened, files);
  };
  const showGiven = (pieces) => {
    givenTitle.textContent = `What the model ${ready ? "gets" : "would get"}: ${pieces.map((piece) => `${piece.path}, ${linesOf(piece)}`).join("; ")}`;
    givenText.textContent = pieces.map((piece) => `--- ${piece.path}, ${linesOf(piece)} ---
${piece.lines.join("\n")}`).join("\n\n");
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
    if (!pick || kind === void 0) return;
    settle("loading");
    const show = (share) => {
      bar.value = share;
      barText.textContent = `${Math.round(share * 100)}%`;
    };
    show(0);
    const free = await room();
    if (kept.read() !== pick.id && free !== void 0 && free < pick.download) {
      settle();
      say(changeStatus, `This browser has room for ${free.toFixed(1)} GB, and that model needs ${pick.download} GB. A private window has less room than an ordinary one.`, "error");
      return;
    }
    say(changeStatus, kept.read() === pick.id ? "Starting the model\u2026" : "Downloading the model. The board above still works.", "wait");
    try {
      await model.load(pick[kind], show);
      ready = pick;
      kept.write(pick.id);
      settle();
      say(changeStatus, "The model is ready. Say what should change, and it writes that.", "ok");
    } catch (error) {
      ready = void 0;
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
      ready = void 0;
      kept.write("");
      say(changeStatus, "The download is gone from this browser.", "ok");
    } catch {
      say(changeStatus, "The download could not be removed here. Clearing this site\u2019s data in your browser\u2019s settings removes it.", "error");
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
      const play = (run2, until) => {
        const { goals, steps } = checkPlan(requestPlan(now.facts, now.languages, run2));
        const more = until !== void 0;
        if (held === 0) player.load(goals, steps.slice(0, until), more);
        else player.extend(steps.slice(held, until), more);
        held = until ?? steps.length;
      };
      const giveUp = (run2, why, tone) => {
        if (run2 && held > 0) {
          const last = checkPlan(requestPlan(now.facts, now.languages, run2)).steps[held - 1];
          if (last) player.extend([{ ...last, title: "No change this time", note: why }]);
        }
        settle();
        say(changeStatus, why, tone);
      };
      let run;
      try {
        say(changeStatus, "The model is making your request a goal for the board\u2026", "wait");
        const goal = readGoal(await model.ask(goalPrompt(request, now.name, pieces)), request);
        if (mine !== asked) return;
        run = { goal, files: pieces.map(({ path }) => path) };
        play(run, UNTIL_WRITTEN);
        title.textContent = `Your change to ${now.name}`;
        caption.textContent = "The model sets the goal, writes the change and asks the Reviewer\u2019s question, all in your browser. The other steps are told, not done: no test or scan runs on the code, and your project is unchanged.";
        goTo(title);
        const files = [];
        const problems = /* @__PURE__ */ new Set();
        for (const [at, piece] of pieces.entries()) {
          const where = pieces.length === 1 ? piece.path : `${piece.path}, file ${at + 1} of ${pieces.length}`;
          say(changeStatus, `The model is writing the change in ${where}\u2026`, "wait");
          const rewrite = readRewrite(await model.ask(codePrompt(request, piece)), piece);
          if (mine !== asked) return;
          if (typeof rewrite === "string") problems.add(rewrite);
          else files.push(changeFile(piece, rewrite));
        }
        if (files.length === 0) {
          return giveUp(run, problems.has("cut") ? "The model\u2019s answer was too long and got cut off, so it is not shown. Ask for something smaller." : problems.has("same") ? "The model gave the code back unchanged. Say more exactly what should be different, or name the file." : "The model\u2019s answer was not a usable edit of that code, so it is not shown. Ask again in other words, or for something smaller.", "error");
        }
        play(run, UNTIL_REVIEWED);
        result.replaceChildren(...changeView(files, ""));
        result.hidden = see.hidden = false;
        say(changeStatus, "The change is below. The model is reading it again as the Reviewer\u2026", "wait");
        const question = readQuestion(await model.ask(reviewPrompt(request, files)));
        if (mine !== asked) return;
        play({ ...run, question });
        result.replaceChildren(...changeView(files, question));
        settle();
        say(changeStatus, "The change is ready below.", "ok");
      } catch (error) {
        if (mine !== asked) return;
        ready = void 0;
        model.stop();
        giveUp(run, error instanceof Stopped ? "Stopped. Start the model again to ask for something else." : whyFailed(error), error instanceof Stopped ? void 0 : "error");
      }
    })();
  });
  for (const { id, label, download, memory } of MODELS) {
    const option = make("option", `${label} (${download} GB, for ${memory} GB of graphics memory)`);
    option.value = id;
    size.append(option);
  }
  if (MODELS.some(({ id }) => id === kept.read())) size.value = kept.read();
  settle();
  void graphics().then((found) => {
    found = standing ? "f16" : found;
    kind = found;
    modelBox.hidden = found === void 0;
    notice.textContent = found === void 0 ? "Code changes aren\u2019t available in this browser, because they need a model that runs on your own graphics card and this browser can\u2019t start one. Try a recent Chrome or Edge on a computer. You can still see which code a request would change." : "A model writes the change in this browser, on your own graphics card. Your code and your request stay on your computer. The model itself comes from Hugging Face, and the code that runs it from GitHub, only when you press the button. The change is made on a copy and shown here, never written to your project.";
  });
  drop.hidden = false;
}
const section = document.querySelector("#sprint");
if (section) start(section);
