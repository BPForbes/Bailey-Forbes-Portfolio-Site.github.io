import { BOARD_STATES, isLegalMove } from "./sprint.js";
import { plainText } from "./whatif-project.js";
const GOAL_IDS = ["a", "b", "c"];
const PLAN_LIMITS = { goalTitle: 32, done: 140, turns: 16, title: 60, note: 240, report: 280 };
const MIN_MOVES = 6;
const LAST_DAY = 10;
const text = (max) => ({ type: "string", maxLength: max });
const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["goals", "turns", "report"],
  properties: {
    goals: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "title", "done"],
        properties: { id: { type: "string", enum: [...GOAL_IDS] }, title: text(PLAN_LIMITS.goalTitle), done: text(PLAN_LIMITS.done) }
      }
    },
    turns: {
      type: "array",
      minItems: 8,
      maxItems: PLAN_LIMITS.turns,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["day", "title", "note", "moves"],
        properties: {
          day: { type: "integer", minimum: 1, maximum: LAST_DAY },
          title: text(PLAN_LIMITS.title),
          note: text(PLAN_LIMITS.note),
          moves: {
            type: "array",
            maxItems: 3,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["goal", "to"],
              properties: { goal: { type: "string", enum: [...GOAL_IDS] }, to: { type: "string", enum: [...BOARD_STATES] } }
            }
          }
        }
      }
    },
    report: text(PLAN_LIMITS.report)
  }
};
const isState = (value) => BOARD_STATES.includes(value);
const isGoalId = (value) => GOAL_IDS.includes(value);
const record = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
const list = (value) => Array.isArray(value) ? value : [];
const words = (value, max) => plainText(typeof value === "string" ? value.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link]") : "", max);
function parsePlan(value) {
  const raw = record(value);
  const goals = /* @__PURE__ */ new Map();
  for (const each of list(raw.goals)) {
    const { id, title, done } = record(each);
    const clean = words(title, PLAN_LIMITS.goalTitle);
    if (isGoalId(id) && !goals.has(id) && clean !== "") goals.set(id, { id, title: clean, done: words(done, PLAN_LIMITS.done) });
  }
  if (goals.size !== GOAL_IDS.length) return void 0;
  const turns = list(raw.turns).slice(0, PLAN_LIMITS.turns).flatMap((each) => {
    const { day, title, note, moves } = record(each);
    const clean = { title: words(title, PLAN_LIMITS.title), note: words(note, PLAN_LIMITS.note) };
    if (clean.title === "" || clean.note === "") return [];
    return [{
      day: typeof day === "number" && Number.isInteger(day) ? day : 0,
      ...clean,
      moves: list(moves).slice(0, 6).map((move) => {
        const { goal, to } = record(move);
        return { goal: typeof goal === "string" ? goal.slice(0, 16) : "", to: typeof to === "string" ? to.slice(0, 16) : "" };
      })
    }];
  });
  return { goals: GOAL_IDS.flatMap((id) => goals.get(id) ?? []), turns, report: words(raw.report, PLAN_LIMITS.report) };
}
const names = (titles) => titles.length < 2 ? titles[0] ?? "" : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;
const isSentBack = ({ from, to }) => to === "in_progress" && from !== "ready";
function stopFor(moves, working) {
  if (moves.some(isSentBack)) return "code";
  const furthest = [...moves].sort((x, y) => BOARD_STATES.indexOf(y.to) - BOARD_STATES.indexOf(x.to))[0];
  switch ((moves.find(({ goal }) => goal === "a") ?? furthest)?.to) {
    case "ready":
      return "plan";
    // The first goal picked up is researched; by the next one there is code to write.
    case "in_progress":
      return working ? "code" : "research";
    case "review":
      return "review";
    case "qa":
      return "qa";
    case "security":
      return "security";
    case "done":
      return "approve";
    default:
      return "code";
  }
}
function checkPlan(plan) {
  const { goals } = plan;
  const board = new Map(goals.map(({ id }) => [id, "backlog"]));
  const titleOf = new Map(goals.map(({ id, title }) => [id, title]));
  const inState = (state) => goals.filter(({ id }) => board.get(id) === state).map(({ title }) => title);
  const steps = [];
  const add = (stop, day2, title, note, sentBack = false) => {
    steps.push({ stop, day: day2, title, note, sentBack, goals: new Map(board) });
  };
  add(
    "plan",
    1,
    "The goals go on the board",
    `The Business Analyst writes three goals, each with what counts as done: ${names([...titleOf.values()])}.`
  );
  let day = 1;
  let refused = 0;
  let moved = 0;
  for (const turn of plan.turns) {
    const working = [...board.values()].some((state) => state !== "backlog" && state !== "ready");
    const legal = [];
    const touched = /* @__PURE__ */ new Set();
    for (const { goal, to } of turn.moves) {
      const from = isGoalId(goal) ? board.get(goal) : void 0;
      if (!isGoalId(goal) || from === void 0 || !isState(to) || to === from || touched.has(goal) || !isLegalMove(from, to)) {
        refused += 1;
        continue;
      }
      touched.add(goal);
      board.set(goal, to);
      legal.push({ goal, from, to });
    }
    if (legal.length === 0 && (turn.moves.length > 0 || ![...board.values()].includes("in_progress"))) continue;
    moved += legal.length;
    day = Math.min(LAST_DAY, Math.max(day, turn.day));
    add(stopFor(legal, working), day, turn.title, turn.note, legal.some(isSentBack));
  }
  if (moved < MIN_MOVES) return void 0;
  const done = inState("done");
  const open = goals.filter(({ id }) => board.get(id) !== "done").map(({ title }) => title);
  add(
    "approve",
    LAST_DAY,
    "Sprint Review",
    done.length === 0 ? "All the teams meet once. Nothing reached Done, so there is nothing to demo yet." : `All the teams meet once and demo what is done: ${names(done)}.`
  );
  add(
    "approve",
    LAST_DAY,
    "You decide",
    done.length === 0 ? "You are the client. With nothing finished, the Orchestrator asks for no approval." : `You are the client. ${plan.report === "" ? "The Orchestrator presents a merge report." : `The merge report: ${plan.report}`} Nothing is pushed until you type /devops push-ok.`
  );
  add(
    "learn",
    LAST_DAY,
    "Retrospective",
    open.length === 0 ? "Each team records what went well and what held it up. All three goals are done, so the next sprint starts from an empty backlog." : `Each team records what went well and what held it up. ${names(open)} ${open.length === 1 ? "carries" : "carry"} into the next sprint.`
  );
  return { goals, steps, refused };
}
const TEST_CHECK = /\btest\b|pytest|phpunit|rspec|busted|prove |ctest|testthat|runtest|eunit/i;
const NOT_A_TEST = /^test |lint|install|--import/i;
const command = (check) => (check.split(/ {2,}/)[0] ?? check).trim();
const isCommand = (check) => !/[<>]/.test(check) && /^([a-z./]|Rscript )/.test(check) && !/^(run|build|rebuild|check|assemble|apply|dry-run) /.test(check);
function mainLanguages(languages) {
  const most = Math.max(0, ...languages.map(({ count }) => count));
  return languages.filter(({ count }) => count * 4 >= most);
}
function commandsFor(languages, most = 3) {
  for (const { checks } of mainLanguages(languages)) {
    const usable = checks.filter(isCommand).map(command);
    if (usable.length > 1) return usable.slice(0, most);
  }
  return [];
}
function testCommand(languages) {
  for (const { checks } of mainLanguages(languages)) {
    const found = checks.filter(isCommand).map(command).find((each) => TEST_CHECK.test(each) && !NOT_A_TEST.test(each));
    if (found !== void 0) return found;
  }
  return void 0;
}
function ideas(facts, languages) {
  const test = testCommand(languages);
  const passes = test === void 0 ? "The tests pass" : `${test} passes`;
  const where = facts.mainFolder === void 0 ? "the main code" : `${facts.mainFolder}/`;
  const found = [];
  if (facts.tests === 0) {
    found.push({
      title: "First test suite",
      caughtBy: "qa",
      done: `${passes}, and a break in the code makes a test fail.`,
      brief: `No test files were found, so the brief names what in ${where} matters most to cover first.`,
      build: `The Coder writes the first tests for ${where} in a separate worktree.`,
      fault: "QA breaks the code on purpose and one test still passes. It checks nothing.",
      fixed: "The empty test now fails when it should."
    });
  } else {
    found.push({
      title: facts.mainFolder === void 0 || facts.mainFolder.length > 14 ? "Error-path tests" : `Error tests for ${facts.mainFolder}/`,
      caughtBy: "qa",
      done: `${passes}, with a test for each error path in ${where}.`,
      brief: `The project already has ${facts.tests} test ${facts.tests === 1 ? "file" : "files"}, so the brief lists the error paths in ${where} that none of them reach.`,
      build: `The Coder adds the missing tests for ${where} in a separate worktree.`,
      fault: "QA tries an empty input and finds a case the new tests miss.",
      fixed: "The empty input has a test now, and the code handles it."
    });
  }
  if (!facts.ci) {
    found.push({
      title: "Checks on every change",
      caughtBy: "security",
      done: "Every pull request runs the build, the tests and the linters.",
      brief: "No CI workflow was found, so the brief lists the checks to run and the order to run them in.",
      build: `The Coder writes a workflow that runs ${names(commandsFor(languages)) || "the project\u2019s own checks"}.`,
      fault: "Security finds that the workflow can write to the repository. It only needs to read.",
      fixed: "The workflow\u2019s permissions are read-only now."
    });
  }
  if (facts.readme === void 0) {
    found.push({
      title: "A README",
      caughtBy: "qa",
      done: "Someone new can install and run the project from the README alone.",
      brief: "There is no README at the top of the project, so the brief collects how it is installed and run.",
      build: "The Coder drafts the README from the project\u2019s own commands.",
      fault: "QA follows the steps on a clean machine and one is missing.",
      fixed: "The missing step is in, and the README works from start to finish."
    });
  }
  if (facts.manifest !== void 0 && !facts.lockfile) {
    found.push({
      title: "Pinned dependencies",
      caughtBy: "security",
      done: "Two installs on different days get the same versions.",
      brief: `${facts.manifest} names dependencies and no lockfile was found, so the brief says which versions are in use.`,
      build: "The Coder adds a lockfile and installs from it.",
      fault: "Security finds a pinned version with a known fault.",
      fixed: "That dependency moves to a fixed version."
    });
  }
  found.push(
    {
      title: "Dependency scan",
      caughtBy: "security",
      done: "No dependency has a known high-severity fault, and a scan says so on each change.",
      brief: `${facts.manifest === void 0 ? "The brief lists what the project depends on" : `The brief reads ${facts.manifest}`} and how each part is used.`,
      build: "The Coder adds the scan and updates what it flags.",
      fault: "Security finds one flagged package that was ignored without a reason.",
      fixed: "The package is updated, so nothing is ignored."
    },
    {
      title: facts.screens ? "Keyboard access" : "Clearer error messages",
      caughtBy: "qa",
      done: facts.screens ? "Every control can be reached and used without a mouse." : "Each error says what went wrong and what to try.",
      brief: facts.screens ? "The brief lists the screens people use most." : "The brief lists the errors people meet most.",
      build: facts.screens ? "The Coder fixes the focus order, screen by screen." : "The Coder rewrites the messages, one module at a time.",
      fault: facts.screens ? "QA gets stuck in a menu that only a mouse can close." : "QA triggers one error that still shows nothing.",
      fixed: facts.screens ? "Escape closes the menu now." : "That error has a message now."
    },
    {
      title: "Up-to-date docs",
      caughtBy: "qa",
      done: "Every command in the docs works as written.",
      brief: `The brief compares ${facts.readme ?? "the docs"} with what the project does today.`,
      build: "The Coder corrects the commands that changed.",
      fault: "QA runs each command and one still fails.",
      fixed: "The last command works."
    }
  );
  return found;
}
function starterGoals(facts, languages) {
  return ideas(facts, languages).slice(0, GOAL_IDS.length).flatMap(({ title, done }, at) => GOAL_IDS[at] === void 0 ? [] : [{ id: GOAL_IDS[at], title, done }]);
}
function scriptedPlan(facts, languages) {
  const goals = starterGoals(facts, languages);
  const [first, second] = ideas(facts, languages);
  const third = goals[2]?.title ?? "";
  const test = testCommand(languages);
  const move = (goal, to) => ({ goal, to });
  const turns = [
    { day: 1, title: "Sprint Planning", note: `Each team plans its sprint. ${first.title} and ${second.title} are picked. ${third} waits in the backlog.`, moves: [move("a", "ready"), move("b", "ready")] },
    { day: 1, title: "Research first", note: `The Researcher reads the project and briefs the Coder. ${first.brief}`, moves: [move("a", "in_progress")] },
    { day: 2, title: "Two goals in progress", note: `${first.build} A second Coder starts on ${second.title}.`, moves: [move("b", "in_progress")] },
    { day: 3, title: "Another team reviews", note: `A Reviewer from the other team reads the change for ${first.title} like a pull request.`, moves: [move("a", "review")] },
    { day: 4, title: "QA tests it", note: `${test === void 0 ? "QA runs the project\u2019s tests" : `QA runs ${test}`}, then goes looking for what the tests miss.`, moves: [move("a", "qa"), move("b", "review")] },
    ...first.caughtBy === "qa" ? [
      { day: 5, title: "Sent back, with a reason", note: `${first.fault} ${first.title} returns to the Coder.`, moves: [move("a", "in_progress")] },
      { day: 6, title: "Fixed and reviewed again", note: `${first.fixed} The fix takes the same route as the first try.`, moves: [move("a", "review"), move("b", "qa")] },
      { day: 7, title: "QA passes it", note: `The change passes this time. ${second.title} moves on to Security.`, moves: [move("a", "qa"), move("b", "security")] },
      { day: 8, title: "Security signs it off", note: `The Security Engineer scans both changes for unsafe code, risky dependencies and leaked secrets. ${second.title} is clear.`, moves: [move("a", "security"), move("b", "done")] }
    ] : [
      { day: 5, title: "Security takes a look", note: `The Security Engineer scans the change for ${first.title} for unsafe code, risky dependencies and leaked secrets.`, moves: [move("a", "security"), move("b", "qa")] },
      { day: 6, title: "Sent back, with a reason", note: `${first.fault} ${first.title} returns to the Coder.`, moves: [move("a", "in_progress")] },
      { day: 7, title: "Fixed and reviewed again", note: `${first.fixed} The fix takes the same route as the first try.`, moves: [move("a", "review"), move("b", "security")] },
      { day: 8, title: "QA passes it again", note: `The change passes its second round. Security clears ${second.title}.`, moves: [move("a", "qa"), move("b", "done")] },
      { day: 9, title: "Security signs it off", note: `The fault is gone, and Security signs ${first.title} clear.`, moves: [move("a", "security")] }
    ],
    { day: 9, title: "The sign-off chain", note: `A teammate checks ${first.title} and the team lead signs it done. The Business Analyst confirms it does what the goal asked for.`, moves: [move("a", "done")] }
  ];
  return {
    goals,
    turns,
    report: `${first.title} and ${second.title} are done. One was sent back once and passed every check on its second round.`
  };
}
export {
  GOAL_IDS,
  PLAN_LIMITS,
  PLAN_SCHEMA,
  checkPlan,
  commandsFor,
  parsePlan,
  scriptedPlan,
  starterGoals
};
