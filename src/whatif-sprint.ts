/**
 * The "What if" demo's sprints: the scripted one a project gets when it is
 * loaded, and the one that plays around a model while it writes a code change.
 *
 * A plan is a list of turns, and `checkPlan` walks it across the DevOps tool's
 * own goal board: a goal moves one state forward or is sent back from a judging
 * state, and anything else is refused, as `board_move_goal` refuses it. The
 * result is a list of steps in the shape the sprint figure plays (src/sprint.ts).
 *
 * No test, review or scan runs on a model's code, so the change's sprint says
 * what each role would do, never that something passed.
 *
 * Pure functions.
 */
import { BOARD_STATES, isLegalMove, type BoardState, type LoopStop } from "./sprint.js";
import type { DetectedLanguage, ProjectFacts } from "./whatif-project.js";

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
  /** What the sprint review and the client's decision say. */
  readonly review?: string;
  readonly decision: string;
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

const LAST_DAY = 10;

const isState = (value: unknown): value is BoardState => (BOARD_STATES as readonly unknown[]).includes(value);
const isGoalId = (value: unknown): value is GoalId => (GOAL_IDS as readonly unknown[]).includes(value);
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
 * days never run backward, and the sprint is closed the way the tool closes it: a
 * review, the client's decision, and a retrospective.
 */
export function checkPlan(plan: Plan): CheckedPlan {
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
    day = Math.min(LAST_DAY, Math.max(day, turn.day));
    add(stopFor(legal, working), day, turn.title, turn.note, legal.some(isSentBack));
  }

  const done = inState("done");
  const open = goals.filter(({ id }) => board.get(id) !== "done").map(({ title }) => title);
  add("approve", LAST_DAY, "Sprint Review", plan.review ?? `All the teams meet once and demo what is done: ${names(done)}.`);
  add("approve", LAST_DAY, "You decide", `You are the client. ${plan.decision}`);
  add("learn", LAST_DAY, "Retrospective",
    open.length === 0
      ? "Each team records what went well and what held it up. All three goals are done, so the next sprint starts from an empty backlog."
      : `Each team records what went well and what held it up. Still open for the next sprint: ${names(open)}.`);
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
      brief: `The project already has tests, so the brief lists the error paths in ${where} that none of them reach.`,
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
    { day: 1, title: "Sprint Planning", note: `Each team plans its sprint. ${first.title} and ${second.title} are picked. The third goal, ${third}, waits in the backlog.`, moves: [move("a", "ready"), move("b", "ready")] },
    { day: 1, title: "Research first", note: `The Researcher reads the project and briefs the Coder. ${first.brief}`, moves: [move("a", "in_progress")] },
    { day: 2, title: "Two goals in progress", note: `${first.build} A second Coder starts on ${second.title}.`, moves: [move("b", "in_progress")] },
    { day: 3, title: "Another team reviews", note: `A Reviewer from the other team reads the change for ${first.title} like a pull request.`, moves: [move("a", "review")] },
    { day: 4, title: "QA tests it", note: `${test === undefined ? "QA runs the project’s tests" : `QA runs ${test}`}, then goes looking for what the tests miss.`, moves: [move("a", "qa"), move("b", "review")] },
    ...(first.caughtBy === "qa"
      ? [
          { day: 5, title: "Sent back, with a reason", note: `${first.fault} ${first.title} returns to the Coder.`, moves: [move("a", "in_progress")] },
          { day: 6, title: "Fixed and reviewed again", note: `${first.fixed} The fix takes the same route as the first try.`, moves: [move("a", "review"), move("b", "qa")] },
          { day: 7, title: "QA passes it", note: `The change passes this time. Security looks at ${second.title} next.`, moves: [move("a", "qa"), move("b", "security")] },
          { day: 8, title: "Security signs it off", note: `The Security Engineer scans both changes for unsafe code, risky dependencies and leaked secrets, and clears ${second.title}.`, moves: [move("a", "security"), move("b", "done")] },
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
    decision: `The merge report: ${first.title} and ${second.title} are done. One was sent back once and passed every check on its second round. Nothing is pushed until you type /devops push-ok.`,
  };
}

/** How many of a request's steps play before the model has written its change, and before it has reviewed it. */
export const UNTIL_WRITTEN = 4;
export const UNTIL_REVIEWED = 5;

export interface RequestRun {
  readonly goal: { readonly title: string; readonly done: string };
  readonly files: readonly string[];
  /** The Reviewer's question, once there is one. */
  readonly question?: string;
}

/**
 * The sprint for a visitor's own request. The model really does the first half:
 * it sets the goal, writes the change and asks the Reviewer's question, so the
 * board holds at each until it is done. The rest is told as what a real sprint
 * would do, because nothing here can run a test or a scan.
 */
export function requestPlan(facts: ProjectFacts, languages: readonly DetectedLanguage[], { goal, files, question = "" }: RequestRun): Plan {
  const [second, third] = starterGoals(facts, languages).map(({ title, done }) => ({ title, done }));
  const { title } = goal;
  const test = testCommand(languages);
  const both = (day: number, name: string, note: string, a: BoardState, b?: BoardState): Turn =>
    ({ day, title: name, note, moves: [{ goal: "a", to: a }, ...(b === undefined ? [] : [{ goal: "b", to: b }])] });
  return {
    goals: [{ id: "a", ...goal }, { id: "b", title: second?.title ?? "", done: second?.done ?? "" }, { id: "c", title: third?.title ?? "", done: third?.done ?? "" }],
    turns: [
      both(1, "Sprint Planning", `The model, as the Orchestrator, made your request a goal. ${title} is done when: ${goal.done}`, "ready", "ready"),
      both(1, "Research first", `The ${files.length === 1 ? "file that fits your request best is" : "files that fit your request best are"} ${names(files)}. The Coder gets the part your words point to.`, "in_progress"),
      { day: 2, title: "The Coder writes it", note: "The model is writing the change now, on a copy in your browser. The board waits here until it has finished.", moves: [{ goal: "b", to: "in_progress" }] },
      both(3, "Another team reviews", "The change is under the board. The model reads it again, as a Reviewer from the other team, and the board waits for its question.", "review"),
      both(4, "Sent back, with a question", question === "" ? "The Reviewer had no clear question this time, so the card goes back for a second look." : `The Reviewer asks: ${question} The card goes back until that is answered.`, "in_progress", "review"),
      both(5, "The second round", "From here the board shows what a real sprint would do. The Coder would answer the question, and the change would take the same route again.", "review", "qa"),
      both(6, "QA would test it", `In a real sprint QA runs ${test ?? "the project’s tests"} and looks for what they miss. This demo runs nothing.`, "qa", "security"),
      both(7, "Security would scan it", "In a real sprint the Security Engineer scans the change for unsafe code, risky dependencies and leaked secrets. This demo scans nothing.", "security", "done"),
      both(9, "The sign-off chain", "In a real sprint a teammate checks the change, the team lead signs it done, and the Business Analyst confirms it does what you asked for.", "done"),
    ],
    review: "All the teams meet once. In a real sprint they demo what is done, your change included.",
    decision: "What is under the board is a draft that nobody has run or tested. Read it, copy it if you want it, and test it yourself. Your project is unchanged.",
  };
}
