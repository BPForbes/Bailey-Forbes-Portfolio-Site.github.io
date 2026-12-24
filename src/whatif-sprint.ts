/**
 * The "What if" demo's sprint: what an Orchestrator may ask for, the rules its
 * plan is held to, and the scripted Orchestrator used when no model can run.
 *
 * A plan is a list of turns. Whoever wrote it, a model or the script, the same
 * `checkPlan` walks it across the DevOps tool's own goal board: a goal moves one
 * state forward or is sent back from a judging state, and anything else is
 * refused, as `board_move_goal` refuses it. The result is a list of steps in the
 * shape the sprint figure plays (src/sprint.ts).
 *
 * Pure functions, shared by the page and the demo Worker (demo-worker/).
 */
import { BOARD_STATES, isLegalMove, type BoardState, type LoopStop } from "./sprint.js";
import { plainText, type DetectedLanguage, type ProjectFacts } from "./whatif-project.js";

export const GOAL_IDS = ["a", "b", "c"] as const;
export type GoalId = (typeof GOAL_IDS)[number];

export interface Goal {
  readonly id: GoalId;
  readonly title: string;
  /** What counts as done. */
  readonly done: string;
}

export interface Turn {
  readonly day: number;
  readonly title: string;
  readonly note: string;
  readonly moves: readonly { readonly goal: string; readonly to: string }[];
}

export interface Plan {
  readonly goals: readonly Goal[];
  readonly turns: readonly Turn[];
  /** The merge report the client would read. */
  readonly report: string;
}

export interface DemoStep {
  readonly stop: LoopStop;
  readonly day: number;
  readonly goals: ReadonlyMap<GoalId, BoardState>;
  readonly title: string;
  readonly note: string;
  readonly sentBack: boolean;
}

export interface CheckedPlan {
  readonly goals: readonly Goal[];
  readonly steps: readonly DemoStep[];
  /** Moves the board refused. */
  readonly refused: number;
}

export const PLAN_LIMITS = { goalTitle: 32, done: 140, turns: 16, title: 60, note: 240, report: 280 } as const;
/** Fewer legal moves than this is not a sprint worth playing. */
const MIN_MOVES = 6;
const LAST_DAY = 10;

const text = (max: number) => ({ type: "string", maxLength: max });

/** The JSON a model is asked for. `checkPlan` never assumes it was followed. */
export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["goals", "turns", "report"],
  properties: {
    goals: {
      type: "array", minItems: 3, maxItems: 3,
      items: {
        type: "object", additionalProperties: false, required: ["id", "title", "done"],
        properties: { id: { type: "string", enum: [...GOAL_IDS] }, title: text(PLAN_LIMITS.goalTitle), done: text(PLAN_LIMITS.done) },
      },
    },
    turns: {
      type: "array", minItems: 8, maxItems: PLAN_LIMITS.turns,
      items: {
        type: "object", additionalProperties: false, required: ["day", "title", "note", "moves"],
        properties: {
          day: { type: "integer", minimum: 1, maximum: LAST_DAY },
          title: text(PLAN_LIMITS.title),
          note: text(PLAN_LIMITS.note),
          moves: {
            type: "array", maxItems: 3,
            items: {
              type: "object", additionalProperties: false, required: ["goal", "to"],
              properties: { goal: { type: "string", enum: [...GOAL_IDS] }, to: { type: "string", enum: [...BOARD_STATES] } },
            },
          },
        },
      },
    },
    report: text(PLAN_LIMITS.report),
  },
} as const;

const isState = (value: unknown): value is BoardState => (BOARD_STATES as readonly unknown[]).includes(value);
const isGoalId = (value: unknown): value is GoalId => (GOAL_IDS as readonly unknown[]).includes(value);
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A web address in a plan could only have come from the project's own words, so it is not passed on. */
const words = (value: unknown, max: number): string =>
  plainText(typeof value === "string" ? value.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link]") : "", max);

/** A plan from an untrusted source with every string cleaned and cut; undefined when it has no three goals. */
export function parsePlan(value: unknown): Plan | undefined {
  const raw = record(value);
  const goals = new Map<GoalId, Goal>();
  for (const each of list(raw.goals)) {
    const { id, title, done } = record(each);
    const clean = words(title, PLAN_LIMITS.goalTitle);
    if (isGoalId(id) && !goals.has(id) && clean !== "") goals.set(id, { id, title: clean, done: words(done, PLAN_LIMITS.done) });
  }
  if (goals.size !== GOAL_IDS.length) return undefined;
  const turns = list(raw.turns).slice(0, PLAN_LIMITS.turns).flatMap((each): Turn[] => {
    const { day, title, note, moves } = record(each);
    const clean = { title: words(title, PLAN_LIMITS.title), note: words(note, PLAN_LIMITS.note) };
    if (clean.title === "" || clean.note === "") return [];
    return [{
      day: typeof day === "number" && Number.isInteger(day) ? day : 0,
      ...clean,
      moves: list(moves).slice(0, 6).map((move) => {
        const { goal, to } = record(move);
        return { goal: typeof goal === "string" ? goal.slice(0, 16) : "", to: typeof to === "string" ? to.slice(0, 16) : "" };
      }),
    }];
  });
  return { goals: GOAL_IDS.flatMap((id) => goals.get(id) ?? []), turns, report: words(raw.report, PLAN_LIMITS.report) };
}

const names = (titles: readonly string[]): string =>
  titles.length < 2 ? (titles[0] ?? "") : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;

interface LegalMove {
  readonly goal: GoalId;
  readonly from: BoardState;
  readonly to: BoardState;
}

const isSentBack = ({ from, to }: LegalMove): boolean => to === "in_progress" && from !== "ready";

/** Where on the loop a turn happens: where goal "a" went, as the marker follows it, or else the furthest move. */
function stopFor(moves: readonly LegalMove[], working: boolean): LoopStop {
  if (moves.some(isSentBack)) return "code";
  const furthest = [...moves].sort((x, y) => BOARD_STATES.indexOf(y.to) - BOARD_STATES.indexOf(x.to))[0];
  switch ((moves.find(({ goal }) => goal === "a") ?? furthest)?.to) {
    case "ready": return "plan";
    // The first goal picked up is researched; by the next one there is code to write.
    case "in_progress": return working ? "code" : "research";
    case "review": return "review";
    case "qa": return "qa";
    case "security": return "security";
    case "done": return "approve";
    default: return "code";
  }
}

/**
 * Walk a plan across the board. Moves the board refuses are counted and dropped,
 * days never run backward, and the sprint is closed the way the tool closes it:
 * a review, the client's decision, and a retrospective. Undefined when too
 * little of the plan is legal to play.
 */
export function checkPlan(plan: Plan): CheckedPlan | undefined {
  const { goals } = plan;
  const board = new Map<GoalId, BoardState>(goals.map(({ id }) => [id, "backlog"]));
  const titleOf = new Map(goals.map(({ id, title }) => [id, title]));
  const inState = (state: BoardState): string[] => goals.filter(({ id }) => board.get(id) === state).map(({ title }) => title);
  const steps: DemoStep[] = [];
  const add = (stop: LoopStop, day: number, title: string, note: string, sentBack = false): void => {
    steps.push({ stop, day, title, note, sentBack, goals: new Map(board) });
  };

  add("plan", 1, "The goals go on the board",
    `The Business Analyst writes three goals, each with what counts as done: ${names([...titleOf.values()])}.`);

  let day = 1;
  let refused = 0;
  let moved = 0;
  for (const turn of plan.turns) {
    const working = [...board.values()].some((state) => state !== "backlog" && state !== "ready");
    const legal: LegalMove[] = [];
    const touched = new Set<GoalId>();
    for (const { goal, to } of turn.moves) {
      const from = isGoalId(goal) ? board.get(goal) : undefined;
      if (!isGoalId(goal) || from === undefined || !isState(to) || to === from || touched.has(goal) || !isLegalMove(from, to)) {
        refused += 1;
        continue;
      }
      touched.add(goal);
      board.set(goal, to);
      legal.push({ goal, from, to });
    }
    // Work with no move on the board is shown only while something is being built.
    if (legal.length === 0 && (turn.moves.length > 0 || ![...board.values()].includes("in_progress"))) continue;
    moved += legal.length;
    day = Math.min(LAST_DAY, Math.max(day, turn.day));
    add(stopFor(legal, working), day, turn.title, turn.note, legal.some(isSentBack));
  }
  if (moved < MIN_MOVES) return undefined;

  const done = inState("done");
  const open = goals.filter(({ id }) => board.get(id) !== "done").map(({ title }) => title);
  add("approve", LAST_DAY, "Sprint Review",
    done.length === 0
      ? "All the teams meet once. Nothing reached Done, so there is nothing to demo yet."
      : `All the teams meet once and demo what is done: ${names(done)}.`);
  add("approve", LAST_DAY, "You decide",
    done.length === 0
      ? "You are the client. With nothing finished, the Orchestrator asks for no approval."
      : `You are the client. ${plan.report === "" ? "The Orchestrator presents a merge report." : `The merge report: ${plan.report}`} Nothing is pushed until you type /devops push-ok.`);
  add("learn", LAST_DAY, "Retrospective",
    open.length === 0
      ? "Each team records what went well and what held it up. All three goals are done, so the next sprint starts from an empty backlog."
      : `Each team records what went well and what held it up. ${names(open)} ${open.length === 1 ? "carries" : "carry"} into the next sprint.`);
  return { goals, steps, refused };
}

interface Idea {
  readonly title: string;
  readonly done: string;
  readonly brief: string;
  readonly build: string;
  readonly fault: string;
  readonly fixed: string;
  /** Who catches the fault. */
  readonly caughtBy: "qa" | "security";
}

const TEST_CHECK = /\btest\b|pytest|phpunit|rspec|busted|prove |ctest|testthat|runtest|eunit/i;
const NOT_A_TEST = /^test |lint|install|--import/i;

/** A check as a person would type it: the tool's note after three spaces is dropped. */
const command = (check: string): string => (check.split(/ {2,}/)[0] ?? check).trim();
/** Only checks that are a command, not a sentence or a template with blanks to fill in. */
const isCommand = (check: string): boolean => !/[<>]/.test(check) && /^([a-z./]|Rscript )/.test(check) && !/^(run|build|rebuild|check|assemble|apply|dry-run) /.test(check);

/** The languages a project is mostly written in, so a helper script does not speak for a C kernel. */
function mainLanguages(languages: readonly DetectedLanguage[]): DetectedLanguage[] {
  const most = Math.max(0, ...languages.map(({ count }) => count));
  return languages.filter(({ count }) => count * 4 >= most);
}

/** The commands worth naming for a project, from its main languages' own checks. */
export function commandsFor(languages: readonly DetectedLanguage[], most = 3): string[] {
  for (const { checks } of mainLanguages(languages)) {
    const usable = checks.filter(isCommand).map(command);
    if (usable.length > 1) return usable.slice(0, most);
  }
  return [];
}

function testCommand(languages: readonly DetectedLanguage[]): string | undefined {
  for (const { checks } of mainLanguages(languages)) {
    const found = checks.filter(isCommand).map(command).find((each) => TEST_CHECK.test(each) && !NOT_A_TEST.test(each));
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Goals that fit what is in the project, most useful first. Always at least three. */
function ideas(facts: ProjectFacts, languages: readonly DetectedLanguage[]): Idea[] {
  const test = testCommand(languages);
  const passes = test === undefined ? "The tests pass" : `${test} passes`;
  const where = facts.mainFolder === undefined ? "the main code" : `${facts.mainFolder}/`;
  const found: Idea[] = [];
  if (facts.tests === 0) {
    found.push({
      title: "First test suite", caughtBy: "qa",
      done: `${passes}, and a break in the code makes a test fail.`,
      brief: `No test files were found, so the brief names what in ${where} matters most to cover first.`,
      build: `The Coder writes the first tests for ${where} in a separate worktree.`,
      fault: "QA breaks the code on purpose and one test still passes. It checks nothing.",
      fixed: "The empty test now fails when it should.",
    });
  } else {
    found.push({
      title: facts.mainFolder === undefined || facts.mainFolder.length > 14 ? "Error-path tests" : `Error tests for ${facts.mainFolder}/`, caughtBy: "qa",
      done: `${passes}, with a test for each error path in ${where}.`,
      brief: `The project already has ${facts.tests} test ${facts.tests === 1 ? "file" : "files"}, so the brief lists the error paths in ${where} that none of them reach.`,
      build: `The Coder adds the missing tests for ${where} in a separate worktree.`,
      fault: "QA tries an empty input and finds a case the new tests miss.",
      fixed: "The empty input has a test now, and the code handles it.",
    });
  }
  if (!facts.ci) {
    found.push({
      title: "Checks on every change", caughtBy: "security",
      done: "Every pull request runs the build, the tests and the linters.",
      brief: "No CI workflow was found, so the brief lists the checks to run and the order to run them in.",
      build: `The Coder writes a workflow that runs ${names(commandsFor(languages)) || "the project’s own checks"}.`,
      fault: "Security finds that the workflow can write to the repository. It only needs to read.",
      fixed: "The workflow’s permissions are read-only now.",
    });
  }
  if (facts.readme === undefined) {
    found.push({
      title: "A README", caughtBy: "qa",
      done: "Someone new can install and run the project from the README alone.",
      brief: "There is no README at the top of the project, so the brief collects how it is installed and run.",
      build: "The Coder drafts the README from the project’s own commands.",
      fault: "QA follows the steps on a clean machine and one is missing.",
      fixed: "The missing step is in, and the README works from start to finish.",
    });
  }
  if (facts.manifest !== undefined && !facts.lockfile) {
    found.push({
      title: "Pinned dependencies", caughtBy: "security",
      done: "Two installs on different days get the same versions.",
      brief: `${facts.manifest} names dependencies and no lockfile was found, so the brief says which versions are in use.`,
      build: "The Coder adds a lockfile and installs from it.",
      fault: "Security finds a pinned version with a known fault.",
      fixed: "That dependency moves to a fixed version.",
    });
  }
  found.push(
    {
      title: "Dependency scan", caughtBy: "security",
      done: "No dependency has a known high-severity fault, and a scan says so on each change.",
      brief: `${facts.manifest === undefined ? "The brief lists what the project depends on" : `The brief reads ${facts.manifest}`} and how each part is used.`,
      build: "The Coder adds the scan and updates what it flags.",
      fault: "Security finds one flagged package that was ignored without a reason.",
      fixed: "The package is updated, so nothing is ignored.",
    },
    {
      title: facts.screens ? "Keyboard access" : "Clearer error messages", caughtBy: "qa",
      done: facts.screens ? "Every control can be reached and used without a mouse." : "Each error says what went wrong and what to try.",
      brief: facts.screens ? "The brief lists the screens people use most." : "The brief lists the errors people meet most.",
      build: facts.screens ? "The Coder fixes the focus order, screen by screen." : "The Coder rewrites the messages, one module at a time.",
      fault: facts.screens ? "QA gets stuck in a menu that only a mouse can close." : "QA triggers one error that still shows nothing.",
      fixed: facts.screens ? "Escape closes the menu now." : "That error has a message now.",
    },
    {
      title: "Up-to-date docs", caughtBy: "qa",
      done: "Every command in the docs works as written.",
      brief: `The brief compares ${facts.readme ?? "the docs"} with what the project does today.`,
      build: "The Coder corrects the commands that changed.",
      fault: "QA runs each command and one still fails.",
      fixed: "The last command works.",
    },
  );
  return found;
}

/** The goals setup would put in the backlog before anyone plans the sprint. */
export function starterGoals(facts: ProjectFacts, languages: readonly DetectedLanguage[]): Goal[] {
  return ideas(facts, languages).slice(0, GOAL_IDS.length)
    .flatMap(({ title, done }, at) => (GOAL_IDS[at] === undefined ? [] : [{ id: GOAL_IDS[at], title, done }]));
}

/**
 * The scripted Orchestrator: a whole sprint for this project with no model. One
 * goal is sent back by whoever would catch its fault and goes round again, one
 * goes straight through, and one waits for the next sprint.
 */
export function scriptedPlan(facts: ProjectFacts, languages: readonly DetectedLanguage[]): Plan {
  const goals = starterGoals(facts, languages);
  const [first, second] = ideas(facts, languages) as [Idea, Idea];
  const third = goals[2]?.title ?? "";
  const test = testCommand(languages);
  const move = (goal: GoalId, to: BoardState) => ({ goal, to });
  const turns: Turn[] = [
    { day: 1, title: "Sprint Planning", note: `Each team plans its sprint. ${first.title} and ${second.title} are picked. ${third} waits in the backlog.`, moves: [move("a", "ready"), move("b", "ready")] },
    { day: 1, title: "Research first", note: `The Researcher reads the project and briefs the Coder. ${first.brief}`, moves: [move("a", "in_progress")] },
    { day: 2, title: "Two goals in progress", note: `${first.build} A second Coder starts on ${second.title}.`, moves: [move("b", "in_progress")] },
    { day: 3, title: "Another team reviews", note: `A Reviewer from the other team reads the change for ${first.title} like a pull request.`, moves: [move("a", "review")] },
    { day: 4, title: "QA tests it", note: `${test === undefined ? "QA runs the project’s tests" : `QA runs ${test}`}, then goes looking for what the tests miss.`, moves: [move("a", "qa"), move("b", "review")] },
    ...(first.caughtBy === "qa"
      ? [
          { day: 5, title: "Sent back, with a reason", note: `${first.fault} ${first.title} returns to the Coder.`, moves: [move("a", "in_progress")] },
          { day: 6, title: "Fixed and reviewed again", note: `${first.fixed} The fix takes the same route as the first try.`, moves: [move("a", "review"), move("b", "qa")] },
          { day: 7, title: "QA passes it", note: `The change passes this time. ${second.title} moves on to Security.`, moves: [move("a", "qa"), move("b", "security")] },
          { day: 8, title: "Security signs it off", note: `The Security Engineer scans both changes for unsafe code, risky dependencies and leaked secrets. ${second.title} is clear.`, moves: [move("a", "security"), move("b", "done")] },
        ]
      : [
          { day: 5, title: "Security takes a look", note: `The Security Engineer scans the change for ${first.title} for unsafe code, risky dependencies and leaked secrets.`, moves: [move("a", "security"), move("b", "qa")] },
          { day: 6, title: "Sent back, with a reason", note: `${first.fault} ${first.title} returns to the Coder.`, moves: [move("a", "in_progress")] },
          { day: 7, title: "Fixed and reviewed again", note: `${first.fixed} The fix takes the same route as the first try.`, moves: [move("a", "review"), move("b", "security")] },
          { day: 8, title: "QA passes it again", note: `The change passes its second round. Security clears ${second.title}.`, moves: [move("a", "qa"), move("b", "done")] },
          { day: 9, title: "Security signs it off", note: `The fault is gone, and Security signs ${first.title} clear.`, moves: [move("a", "security")] },
        ]),
    { day: 9, title: "The sign-off chain", note: `A teammate checks ${first.title} and the team lead signs it done. The Business Analyst confirms it does what the goal asked for.`, moves: [move("a", "done")] },
  ];
  return {
    goals,
    turns,
    report: `${first.title} and ${second.title} are done. One was sent back once and passed every check on its second round.`,
  };
}
