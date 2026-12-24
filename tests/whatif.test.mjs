/** The "What if" demo's reading of a project and its scripted sprints. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLegalMove } from "../modules/sprint.js";
import { TOOL_LANGUAGES } from "../modules/whatif-languages.js";
import { detectLanguages, isSecretPath, isWalked, plainText, projectFacts, tidyPaths } from "../modules/whatif-project.js";
import { UNTIL_REVIEWED, UNTIL_WRITTEN, checkPlan, commandsFor, requestPlan, scriptedPlan, starterGoals } from "../modules/whatif-sprint.js";
import { ReadError, filesFromEntry, filesFromInput, parseRepoLink, readFiles, readRepo } from "../modules/whatif-source.js";

const NODE = ["package.json", "package-lock.json", "README.md", "src/index.ts", "src/app.ts", "tests/app.test.ts", ".github/workflows/ci.yml"];

test("files that may hold secrets are recognised, and their look-alikes are not", () => {
  for (const path of [".env", ".env.local", "api/prod.env", ".dev.vars", "certs/server.pem", "id_rsa", "id_ed25519.pub", ".npmrc", "infra/main.tfvars",
    ".aws/config", "home/.ssh/known_hosts", "secrets/db.txt", "config/credentials.json", "gcp-service-account.json", "my_client_secret_2.json", "app.keystore"]) {
    assert.equal(isSecretPath(path), true, path);
  }
  for (const path of ["src/environment.ts", "README.md", "docs/secrets.md", "src/keyboard.ts", "package.json", "src/credentials.ts", "src/key/index.ts"]) {
    assert.equal(isSecretPath(path), false, path);
  }
});

test("dependency and build folders are never walked", () => {
  assert.equal(isWalked("node_modules/x/package.json"), false);
  assert.equal(isWalked("packages/a/dist/main.js"), false);
  assert.equal(isWalked("src/build.ts"), true);
  const tidy = tidyPaths(["a.ts", "a.ts", "node_modules/b.ts", ".env", "", "c/.env.local"]);
  assert.deepEqual(tidy, { paths: ["a.ts"], secrets: 2 });
});

test("plain text drops hidden and reordering characters, and is cut by character", () => {
  assert.equal(plainText("a\u202eb\u200bc\u0007d\u{e0041}", 20), "abc d");
  assert.equal(plainText("😀😀😀", 2), "😀😀");
  assert.equal(plainText("a \n\n b", 20), "a b");
  assert.equal(plainText(undefined, 5), "");
});

test("languages are detected by the tool's rules, strongest evidence first", () => {
  const found = detectLanguages(NODE).map(({ id }) => id);
  assert.equal(found.includes("typescript") || found.includes("javascript-typescript"), true, found.join());
  assert.equal(detectLanguages(["Cargo.toml", "src/main.rs"])[0].name, "Rust");
  assert.deepEqual(detectLanguages(["notes.zzz"]), []);
  assert.equal(TOOL_LANGUAGES.length, 40);
});

const PROJECTS = {
  "a complete Node project": NODE,
  "a bare Rust project": ["Cargo.toml", "src/main.rs"],
  "a Python project with no lockfile": ["requirements.txt", "app/main.py", "README.md"],
  "a site": ["index.html", "css/a.css"],
  "nothing the tool knows": ["notes.zzz"],
};

function isWholeSprint(checked) {
  assert.equal(checked.refused, 0);
  assert.deepEqual([...checked.steps.at(-1).goals.values()], ["done", "done", "backlog"]);
  assert.equal(checked.steps.filter(({ sentBack }) => sentBack).length, 1);
  for (let at = 1; at < checked.steps.length; at += 1) {
    const [was, is] = [checked.steps[at - 1], checked.steps[at]];
    assert.ok(is.day >= was.day);
    for (const [id, state] of is.goals) {
      if (state !== was.goals.get(id)) assert.ok(isLegalMove(was.goals.get(id), state), `${id}: ${was.goals.get(id)} to ${state}`);
    }
  }
}

for (const [name, paths] of Object.entries(PROJECTS)) {
  test(`the scripted sprint is a whole legal sprint for ${name}`, () => {
    const languages = detectLanguages(paths);
    const plan = scriptedPlan(projectFacts(paths), languages);
    isWholeSprint(checkPlan(plan));
    const words = JSON.stringify(plan);
    assert.doesNotMatch(words, /undefined|\bnull\b|—|\.\./);
    assert.deepEqual(starterGoals(projectFacts(paths), languages), plan.goals);
  });
}

test("a helper script does not speak for the main language", () => {
  const kernel = detectLanguages([...Array.from({ length: 40 }, (_, n) => `kernel/${n}.c`), "tools/package.json", "tools/a.js"]);
  assert.deepEqual(commandsFor(kernel), []);
  assert.match(scriptedPlan(projectFacts(["kernel/a.c"]), kernel).goals[0].done, /^The tests pass/);
});

test("the script speaks about what is and is not in the project", () => {
  const titles = (paths) => starterGoals(projectFacts(paths), detectLanguages(paths)).map(({ title }) => title);
  assert.deepEqual(titles(["Cargo.toml", "src/main.rs"]), ["First test suite", "Checks on every change", "A README"]);
  assert.deepEqual(titles(NODE)[0], "Error tests for src/");
  assert.equal(titles(NODE).includes("A README"), false);
  assert.ok(commandsFor(detectLanguages(["Cargo.toml"])).some((each) => each.startsWith("cargo ")));
});

const goals = [{ id: "a", title: "One", done: "x" }, { id: "b", title: "Two", done: "x" }, { id: "c", title: "Three", done: "x" }];
const turn = (day, ...moves) => ({ day, title: "T", note: "N", moves: moves.map(([goal, to]) => ({ goal, to })) });

test("the board refuses skipped states, unknown goals and repeated moves, and says how many", () => {
  const checked = checkPlan({ goals, decision: "", turns: [
    turn(1, ["a", "ready"], ["b", "done"]), turn(5, ["a", "in_progress"], ["z", "ready"]), turn(2, ["a", "review"]),
    turn(6, ["a", "security"]), turn(6, ["a", "qa"], ["a", "security"]), turn(7, ["a", "in_progress"]), turn(99, ["a", "review"]),
  ] });
  assert.equal(checked.refused, 4);
  assert.deepEqual(checked.steps.map(({ day }) => day), [1, 1, 5, 5, 6, 7, 10, 10, 10, 10]);
  assert.deepEqual(checked.steps.map(({ stop }) => stop), ["plan", "plan", "research", "review", "qa", "code", "review", "approve", "approve", "learn"]);
});

test("a request's sprint holds while the model works, says what is not done, and ends like any other", () => {
  const run = { goal: { title: "Clearer errors", done: "A bad file names its line." }, files: ["src/a.ts"] };
  const plan = (question) => checkPlan(requestPlan(projectFacts(NODE), detectLanguages(NODE), question === undefined ? run : { ...run, question }));
  const whole = plan("What if the file is empty?").steps;
  isWholeSprint(plan("Why?"));
  // What has played is never rewritten by what comes later.
  assert.deepEqual(plan().steps.slice(0, UNTIL_REVIEWED), whole.slice(0, UNTIL_REVIEWED));
  assert.equal(whole[UNTIL_WRITTEN - 1].goals.get("a"), "in_progress");
  assert.equal(whole[UNTIL_REVIEWED - 1].goals.get("a"), "review");
  assert.match(whole[UNTIL_REVIEWED].note, /What if the file is empty\?/);
  assert.match(whole.find(({ stop }) => stop === "qa").note, /runs nothing/);
  assert.match(whole.find(({ stop }) => stop === "security").note, /scans nothing/);
  for (const { title, note } of whole) assert.doesNotMatch(`${title} ${note}`, /\bpass(es|ed)\b|undefined/);
});

test("links to the three hosts are understood in the forms people paste", () => {
  const github = { host: "github", path: "owner/project", name: "project" };
  for (const link of ["https://github.com/owner/project", "github.com/owner/project/", " https://www.github.com/owner/project.git ", "git@github.com:owner/project.git",
    "ssh://git@github.com/owner/project.git", "https://github.com/owner/project/tree/main/src?x=1#y", "git://github.com/owner/project"]) {
    assert.deepEqual(parseRepoLink(link), github, link);
  }
  assert.deepEqual(parseRepoLink("https://gitlab.com/group/sub/project/-/tree/main"), { host: "gitlab", path: "group/sub/project", name: "project" });
  assert.deepEqual(parseRepoLink("https://bitbucket.org/team/project/src/main/"), { host: "bitbucket", path: "team/project", name: "project" });
  for (const other of ["https://codeberg.org/a/b", "https://git.example.com/a/b.git", "https://github.com.evil.test/a/b"]) assert.equal(parseRepoLink(other), "unsupported", other);
  for (const bad of ["", "hello", "https://github.com/owner", "file:///etc/passwd", "javascript:alert(1)", "https://github.com/../x", "https://github.com/a/b%2f..", "https://github.com/a b/c"]) {
    assert.equal(parseRepoLink(bad), undefined, bad);
  }
});

function host(answers) {
  const seen = [];
  const fetcher = async (url, init) => {
    seen.push(url);
    assert.equal(init.credentials, "omit");
    const answer = answers(url);
    if (answer instanceof Error) throw answer;
    return new Response(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200, headers: answer.headers ?? {} });
  };
  return { fetcher, seen };
}

test("a GitHub project is listed by name, and a file is opened once, when asked for, and never a secret", async () => {
  const { fetcher, seen } = host((url) => url.startsWith("https://api.github.com/")
    ? { body: { truncated: true, tree: [{ path: "README.md", type: "blob" }, { path: "src", type: "tree" }, { path: ".env", type: "blob" }, { path: "package.json", type: "blob" }] } }
    : url.endsWith("package.json") ? { status: 500 } : { body: "Hello" });
  const { read, ...project } = await readRepo(parseRepoLink("github.com/o/p"), fetcher);
  assert.deepEqual(project, { name: "p", paths: ["README.md", "package.json"], secrets: 1, partial: true, opens: 12 });
  assert.equal(seen.length, 1);
  assert.deepEqual([await read("README.md"), await read("README.md"), await read("package.json"), await read(".env"), await read("../x")], ["Hello", "Hello", "", "", ""]);
  assert.equal(seen.length, 3);
  assert.equal(seen.some((url) => url.includes(".env")), false);
});

test("GitLab and Bitbucket are read page by page, and never off their own API", async () => {
  const gitlab = host((url) => url.includes("&page=1") ? { body: [{ path: "a.rs", type: "blob" }], headers: { "x-next-page": "2" } }
    : url.includes("&page=2") ? { body: [{ path: "Cargo.toml", type: "blob" }] } : { body: "[package]" });
  assert.deepEqual((await readRepo(parseRepoLink("gitlab.com/g/s/p"), gitlab.fetcher)).paths, ["a.rs", "Cargo.toml"]);
  assert.match(gitlab.seen[0], /projects\/g%2Fs%2Fp\/repository/);

  const bitbucket = host((url) => url.includes("max_depth")
    ? { body: { values: [{ path: "a.py", type: "commit_file" }, { path: "d", type: "commit_directory" }], next: "https://evil.test/2.0/" } } : { body: "" });
  assert.deepEqual((await readRepo(parseRepoLink("bitbucket.org/w/p"), bitbucket.fetcher)).paths, ["a.py"]);
  assert.equal(bitbucket.seen.every((url) => url.startsWith("https://api.bitbucket.org/")), true);
});

test("a host that says no gives the visitor a reason and a way on", async () => {
  const ref = parseRepoLink("github.com/o/p");
  for (const [answer, words] of [[{ status: 404 }, /No public project/], [{ status: 403 }, /limit/], [{ status: 409 }, /empty/], [{ status: 500 }, /just now/],
    [new TypeError("x"), /did not answer/], [{ body: { tree: [] } }, /no files/]]) {
    await assert.rejects(readRepo(ref, host(() => answer).fetcher), (error) => error instanceof ReadError && words.test(error.message));
  }
});

const file = (path, text) => Object.assign(new Blob([text]), { webkitRelativePath: path });

test("a chosen folder is read by its own paths, and secrets are not opened", async () => {
  const secret = { path: ".env", open: () => assert.fail("opened a secret") };
  const { name, files } = filesFromInput([file("proj/README.md", "Hi"), file("proj/src/a.go", "x")]);
  assert.equal(name, "proj");
  const { read, ...project } = readFiles(name, [...files, secret, { path: "big.go", open: async () => new Blob(["x".repeat(300_000)]) }]);
  assert.deepEqual(project, { name: "proj", paths: ["README.md", "src/a.go", "big.go"], secrets: 1, partial: false, opens: 200 });
  // A file too long to work on whole is not worked on.
  assert.deepEqual([await read("README.md"), await read(".env"), await read("big.go")], ["Hi", "", ""]);
  assert.throws(() => readFiles("x", [secret]), ReadError);
});

const fileEntry = (name, text = "") => ({ name, isDirectory: false, file: (ok) => ok(new Blob([text])) });
const folderEntry = (name, ...batches) => ({
  name, isDirectory: true,
  createReader: () => { const left = [...batches]; return { readEntries: (ok) => ok(left.shift() ?? []) }; },
});

test("a dropped folder is walked batch by batch, without opening node_modules", async () => {
  const modules = { name: "node_modules", isDirectory: true, createReader: () => assert.fail("walked node_modules") };
  const { files, partial } = await filesFromEntry(folderEntry("p", [fileEntry("a.ts")], [folderEntry("src", [fileEntry("b.ts", "hey")]), modules]));
  assert.deepEqual(files.map(({ path }) => path), ["a.ts", "src/b.ts"]);
  assert.equal(partial, false);
  assert.equal(await (await files[1].open()).text(), "hey");
});
