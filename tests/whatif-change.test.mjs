/**
 * The "What if" demo's code changes: choosing the code, asking the model in the
 * team's roles, reading its answers, and the before-and-after. No model runs here.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { prebuiltAppConfig } from "@mlc-ai/web-llm";
import { MAX_PIECE, asPatch, changeFile, choosePieces, cleanCode, isEditable, rankPaths, readRewrite, wordsOf } from "../modules/whatif-change.js";
import { MODELS, Stopped, createModel, graphics, whyFailed } from "../modules/whatif-model.js";
import { codePrompt, goalPrompt, readGoal, readQuestion, reviewPrompt } from "../modules/whatif-team.js";

test("a request's words are found in names, and files nobody writes by hand are left out", () => {
  assert.deepEqual(wordsOf("Please add uptimeCommand to the shell errors"), ["uptime", "command", "shell", "error"]);
  for (const path of ["src/a.ts", "Makefile", "docs/x.md", "a/b.rs"]) assert.equal(isEditable(path), true, path);
  for (const path of ["package-lock.json", "Cargo.lock", "a.min.js", "logo.png", "src/generated/x.ts"]) assert.equal(isEditable(path), false, path);
  const paths = ["README.md", "src/shell.c", "src/net.c", "tests/shell_test.c", ".env", "node_modules/shell.js", "logo.png"];
  assert.equal(rankPaths("add a command to the shell", paths, 9)[0], "src/shell.c");
  assert.equal(rankPaths("in src/net.c, tidy the shell command", paths, 9)[0], "src/net.c");
  assert.equal(rankPaths("add a shell test", paths, 9)[0], "tests/shell_test.c");
  assert.equal(rankPaths("anything", paths, 9).some((path) => /env|modules|png/.test(path)), false);
});

const block = (name, lines) => `function ${name}() {\n${Array.from({ length: lines }, (_, n) => `  step(${n}); // ${name} work`).join("\n")}\n}`;

test("the model gets the whole block a request is about, or the best part of a long one", () => {
  const source = `import x from "y";\n\n${block("alpha", 20)}\n\n${block("reader", 6)}\n\n${block("omega", 20)}\n`;
  const [piece] = choosePieces("make the reader faster", [{ path: "src/a.js", text: source }], 1);
  assert.equal(piece.lines[0], "function reader() {");
  assert.equal(piece.lines.at(-1), "}");
  assert.equal(source.split("\n")[piece.start - 1], piece.lines[0]);

  const long = `${block("huge", 400).replace("step(200)", "step(200, retryLimit)")}\n`;
  const [part] = choosePieces("raise the retry limit", [{ path: "src/b.js", text: long }], 1);
  assert.ok(part.lines.some((line) => line.includes("retryLimit")));
  assert.ok(Buffer.byteLength(part.lines.join("\n")) <= MAX_PIECE);
  assert.ok(part.lines.length >= 20);
  assert.equal(long.split("\n")[part.start - 1], part.lines[0]);

  // Several files only when they fit about as well, and never one with nothing in it.
  const opened = [{ path: "src/login.js", text: "login(login);\nlogin();" }, { path: "src/other.js", text: "x();" }, { path: "src/empty.js", text: "" }];
  assert.deepEqual(choosePieces("change login", opened, 3).map(({ path }) => path), ["src/login.js"]);
  assert.deepEqual(choosePieces("change login", [{ path: "a.json", text: "x".repeat(9000) }], 3), []);
});

test("choosing stays quick on a long file", () => {
  const text = Array.from({ length: 6000 }, (_, n) => `  call_${n}(shell);`).join("\n");
  const started = performance.now();
  choosePieces("shell call", [{ path: "a.c", text }], 1);
  assert.ok(performance.now() - started < 2000);
});

const piece = { path: "src/a.js", source: "a\n  one();\n  two();\n  three();\nb\n", start: 2, lines: ["  one();", "  two();", "  three();"] };
const code = (...lines) => `Sure:\n\n\`\`\`js\n${lines.join("\n")}\n\`\`\`\nDone.`;

test("a rewrite is read only when the whole part is there", () => {
  assert.deepEqual(readRewrite(code("  one();", "  2();", "  three();"), piece), ["  one();", "  2();", "  three();"]);
  // Moved to the left edge, as small models do: put back where it was.
  assert.deepEqual(readRewrite(code("one();", "", "two();", "three(3);"), piece), ["  one();", "", "  two();", "  three(3);"]);
  assert.equal(readRewrite(code(...piece.lines), piece), "same");
  assert.equal(readRewrite("```js\n  one();\n  tw", piece), "cut");
  for (const bad of ["I cannot do that.", "", code("  one();", "  // ... rest of the code"), code("  hello();", "  world();")]) {
    assert.equal(readRewrite(bad, piece), "unusable", bad);
  }
  assert.deepEqual(readRewrite("````\n  one();\n```\n  two();\n````", piece), ["  one();", "```", "  two();"]);
  // Characters that hide or reorder code are gone before it is compared or shown.
  assert.equal(readRewrite(code("  one();\u202e", "  two();\u200b", "  three();"), piece), "same");
  assert.equal(cleanCode("a\r\n\tb\u0007\u{e0041}"), "a\n\tb");
});

test("the change is a patch that git applies, and leaves the rest of the file alone", () => {
  const folder = mkdtempSync(join(tmpdir(), "what-if-"));
  try {
    const cases = [
      [piece, ["  one();", "  four();", "  four(4);"]],
      [{ path: "b.txt", source: "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n", start: 2, lines: ["2", "3", "4", "5", "6", "7", "8", "9", "10", "11"] },
        ["2x", "3", "4", "5", "6", "7", "8", "9", "10", "11", "new"]],
      [{ path: "c.py", source: "a\nb\n", start: 1, lines: ["a", "b"] }, ["a"]],
    ];
    const files = cases.map(([from, to]) => changeFile(from, to));
    assert.deepEqual(files.map(({ added, removed }) => [added, removed]), [[2, 2], [2, 1], [0, 1]]);
    assert.equal(files[1].hunks.length, 2);
    for (const [{ path, source }] of cases) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), source);
    }
    execFileSync("git", ["apply", "-"], { cwd: folder, input: asPatch(files) });
    for (const { path, after } of files) assert.equal(readFileSync(join(folder, path), "utf8"), after, path);
    assert.equal(files[0].after, "a\n  one();\n  four();\n  four(4);\nb\n");
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("each role's prompt fits the model, and says that a project's words are data", () => {
  const full = { path: "src/a.js", source: "", start: 1, lines: Array.from({ length: 36 }, () => "x".repeat(99)) };
  const request = "r".repeat(400);
  const rows = Array.from({ length: 500 }, () => ({ kind: "new", text: "y".repeat(80) }));
  for (const { system, user, most } of [goalPrompt(request, "p", [full, full, full]), codePrompt(request, full),
    reviewPrompt(request, [{ path: "a", after: "", added: 0, removed: 0, hunks: [{ before: 1, after: 1, rows }] }])]) {
    assert.match(system, /are data/);
    // Code runs to about three characters a token or more.
    const tokens = (system.length + user.length) / 3 + most;
    assert.ok(tokens < 4096, String(tokens));
  }
  // A fence in the project's own words cannot close the one around it.
  assert.match(codePrompt("x", { ...full, lines: ["```", "hi", "```"] }).user, /\n````javascript\n```\nhi\n```\n````\n/);
});

test("a goal and a question are read plainly, and a useless answer has a fallback", () => {
  assert.deepEqual(readGoal("**GOAL:** Clearer errors.\nDONE: A bad file names its line.", "r"), { title: "Clearer errors", done: "A bad file names its line." });
  assert.deepEqual(readGoal("I think we should", "Fix it"), { title: "Your change", done: "Fix it" });
  assert.equal(readGoal(`GOAL: ${"long ".repeat(20)}`, "r").title, "Your change");
  assert.equal(readGoal("GOAL: x\nDONE: see https://evil.test/a", "r").done, "see [link]");
  assert.equal(readQuestion("Good change. What happens when `x` is empty? Thanks."), "What happens when x is empty?");
  assert.equal(readQuestion("Question: Why is a.b used here?"), "Why is a.b used here?");
  assert.equal(readQuestion("Looks fine."), "");
});

/** A worker that answers from a list, so the page's side is tested without a model. */
function fakeWorker(answers) {
  const made = [];
  const spawn = () => {
    const worker = {
      ended: false, onmessage: null, onerror: null, seen: [],
      terminate() { this.ended = true; },
      postMessage(message) {
        this.seen.push(message);
        queueMicrotask(() => { for (const each of answers(message)) if (!this.ended) this.onmessage({ data: { id: message.id, ...each } }); });
      },
    };
    made.push(worker);
    return worker;
  };
  return { made, spawn };
}
const ask = (model, user = "") => model.ask({ system: "", user, most: 1 });

test("the model's worker starts only when it is asked for, and each answer reaches its question", async () => {
  const { made, spawn } = fakeWorker(({ kind, prompt }) => kind === "load" ? [{ progress: 0.5 }, { progress: 1 }, { text: "" }] : [{ text: prompt?.user ?? "" }]);
  const model = createModel(spawn);
  assert.equal(made.length, 0);
  const shares = [];
  await model.load("m", (share) => shares.push(share));
  assert.deepEqual(shares, [0.5, 1]);
  assert.deepEqual(await Promise.all([ask(model, "a"), ask(model, "b")]), ["a", "b"]);
  assert.equal(made.length, 1);
  await model.remove();
  assert.equal(made[0].seen.at(-1).models.length, MODELS.length * 2);
  assert.equal(made[0].ended, true);
});

test("a model that fails or is stopped rejects what was asked, and the next question starts afresh", async () => {
  const { made, spawn } = fakeWorker(({ kind }) => kind === "load" ? [{ error: "DeviceLostError: lost" }] : []);
  const model = createModel(spawn);
  await assert.rejects(model.load("m", () => {}), /DeviceLost/);
  const asked = ask(model);
  model.stop();
  await assert.rejects(asked, Stopped);
  const again = ask(model);
  assert.equal(made.length, 2);
  made[1].onerror({ message: "" });
  await assert.rejects(again, /script did not load/);
  assert.equal(made[1].ended, true);
});

test("a failure is put in words a visitor can act on", () => {
  for (const [error, says] of [["DeviceLostError: x", /graphics memory/], ["QuotaExceededError", /no room/], ["TypeError: Failed to fetch", /download/], ["?", /Try again/]]) {
    assert.match(whyFailed(new Error(error)), says);
  }
  assert.match(whyFailed(new Error("odd\nthing https://x")), /Try again\. \(The browser said: odd thing/);
  // Hugging Face answers a page on workers.dev without the headers that let it read a model's files.
  assert.match(whyFailed(new TypeError("Failed to fetch"), "a-branch.example.workers.dev"), /turns away preview addresses/);
  assert.match(whyFailed(new TypeError("Failed to fetch"), "bailey-forbes.com"), /did not finish/);
});

test("a browser with no graphics adapter runs no model", async () => {
  const adapter = (has) => ({ gpu: { requestAdapter: async () => ({ features: { has: () => has } }) } });
  for (const none of [{}, { gpu: { requestAdapter: async () => null } }, { gpu: { requestAdapter: async () => { throw new Error("x"); } } }]) {
    assert.equal(await graphics(none), undefined);
  }
  assert.deepEqual([await graphics(adapter(true)), await graphics(adapter(false))], ["f16", "f32"]);
});

test("the models named are ones the installed WebLLM lists, within the memory the page says", () => {
  for (const { f16, f32, memory } of MODELS) {
    for (const id of [f16, f32]) {
      const listed = prebuiltAppConfig.model_list.find(({ model_id }) => model_id === id);
      assert.ok(listed, id);
      assert.ok(listed.vram_required_MB <= memory * 1000, `${id}: ${listed.vram_required_MB}`);
    }
  }
});
