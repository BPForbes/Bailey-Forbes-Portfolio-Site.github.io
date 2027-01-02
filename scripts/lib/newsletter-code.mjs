/**
 * Code in a newsletter: where it comes from, how it is coloured, and what changed in it.
 *
 * An author names code by its path in the project's repository and its lines, as GitHub
 * does: `src/heap.c#L40-L62`. A reader (githubReader, localReader) fetches the file at one
 * commit, so the lines an email shows are the lines its link opens, for good.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { posix } from "node:path";

import { diffArrays } from "diff";
import { all, createLowlight } from "lowlight";

/** The most lines one excerpt, and one comparison, may show. */
export const MAX_CODE_LINES = 40;
export const MAX_DIFF_LINES = 60;

/**
 * @typedef {object} CodeReader
 * @property {string} repo   "owner/name"
 * @property {string} commit The newsletter's commit, full length.
 * @property {(path: string, ref?: string) => Promise<string|undefined>} read  At `commit`, or at `ref`.
 * @property {(ref: string) => Promise<string|undefined>} resolve  A tag, branch or commit as a full commit.
 *
 * @typedef {{ path: string, from?: number, to?: number }} CodeReference
 * @typedef {{ kind: "same"|"added"|"removed", text: string }} DiffLine
 * @typedef {{ text: string, kind?: string }} Token
 */

/** A mistake in the newsletter file, in words for its author. */
export class NewsletterProblem extends Error {}

/**
 * Read `path#L1-L2`. Paths are relative to the file that names them and may not leave the
 * repository.
 *
 * @param {string} value
 * @param {string} [base]  The folder of the file that names it.
 * @returns {CodeReference}
 */
export function parseReference(value, base = "") {
  const [, rawPath = "", hash] = /^([^#]*)(?:#(.*))?$/.exec(value.trim()) ?? [];
  let path;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    throw new NewsletterProblem(`"${value}" is not a readable path`);
  }
  path = posix.normalize(path.startsWith("/") ? path.slice(1) : posix.join(base, path));
  if (!path || path === "." || path.startsWith("..") || path.startsWith("/") || path.includes("\\")) {
    throw new NewsletterProblem(`"${value}" is not a file in this repository`);
  }
  if (hash === undefined) return { path };
  const [, from, to] = /^L(\d+)(?:-L(\d+))?$/.exec(hash) ?? [];
  if (!from) throw new NewsletterProblem(`"${value}" should name lines as #L10 or #L10-L24`);
  const first = Number(from);
  const last = Number(to ?? from);
  if (first < 1 || last < first) throw new NewsletterProblem(`"${value}" has its lines the wrong way round`);
  return { path, from: first, to: last };
}

/** @param {string} path */
const encodePath = (path) => path.split("/").map(encodeURIComponent).join("/");

/** Where GitHub shows these lines at this commit. @param {CodeReader} reader @param {CodeReference} ref */
export function codeUrl(reader, { path, from, to }) {
  const lines = from ? `#L${from}${to && to !== from ? `-L${to}` : ""}` : "";
  return `https://github.com/${reader.repo}/blob/${reader.commit}/${encodePath(path)}${lines}`;
}

/** "src/heap.c, lines 40 to 62" @param {CodeReference} ref */
export const codeLabel = ({ path, from, to }) => `${path}${from ? (to && to !== from ? `, lines ${from} to ${to}` : `, line ${from}`) : ""}`;

/** @param {string} source */
const linesOf = (source) => source.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");

/** @param {CodeReader} reader @param {CodeReference} ref */
export async function readText(reader, ref) {
  const source = await reader.read(ref.path);
  if (source === undefined) throw new NewsletterProblem(`${ref.path} is not in the repository`);
  if (source.includes("\u0000")) throw new NewsletterProblem(`${ref.path} is not a text file`);
  return source;
}

/** @param {CodeReader} reader @param {CodeReference} ref */
export async function readCode(reader, ref) {
  const lines = linesOf(await readText(reader, ref));
  const from = ref.from ?? 1;
  const to = ref.to ?? lines.length;
  if (to > lines.length) throw new NewsletterProblem(`${ref.path} has ${lines.length} lines, so line ${to} is not there`);
  if (to - from + 1 > MAX_CODE_LINES) throw new NewsletterProblem(`${codeLabel(ref)} is ${to - from + 1} lines; show ${MAX_CODE_LINES} at most`);
  return undent(lines.slice(from - 1, to)).join("\n");
}

/** Lines without the indent they all share. @param {string[]} lines */
function undent(lines) {
  const indents = lines.filter((line) => line.trim()).map((line) => /^[ \t]*/.exec(line)?.[0] ?? "");
  let shared = indents[0] ?? "";
  for (const indent of indents) while (!indent.startsWith(shared)) shared = shared.slice(0, -1);
  return lines.map((line) => line.slice(Math.min(shared.length, line.length)));
}

/**
 * What changed in these lines since `from` (a tag, branch or commit).
 *
 * @param {CodeReader} reader
 * @param {CodeReference} ref
 * @param {string} since
 * @returns {Promise<{ lines: DiffLine[], href: string }>}
 */
export async function readDiff(reader, ref, since) {
  const base = await reader.resolve(since);
  if (!base) throw new NewsletterProblem(`"${since}" is not a tag, branch or commit of ${reader.repo}`);
  const after = linesOf(await readText(reader, ref));
  const from = ref.from ?? 1;
  const to = ref.to ?? after.length;
  if (to > after.length) throw new NewsletterProblem(`${ref.path} has ${after.length} lines, so line ${to} is not there`);
  const earlier = await reader.read(ref.path, base);
  const before = earlier === undefined ? [] : linesOf(earlier);
  /** @type {DiffLine[]} */
  const lines = [];
  let at = 1;
  for (const part of diffArrays(before, after)) {
    for (const text of part.value) {
      // A removed line sits just before new line `at`; it belongs to the range when that line, or the one above, does.
      const inside = part.removed ? at >= from && at <= to + 1 : at >= from && at <= to;
      if (inside) lines.push({ kind: part.added ? "added" : part.removed ? "removed" : "same", text });
      if (!part.removed) at += 1;
    }
  }
  if (!lines.some((line) => line.kind !== "same")) throw new NewsletterProblem(`${codeLabel(ref)} did not change since ${since}`);
  if (lines.length > MAX_DIFF_LINES) throw new NewsletterProblem(`the change in ${codeLabel(ref)} is ${lines.length} lines; show ${MAX_DIFF_LINES} at most`);
  const texts = undent(lines.map((line) => line.text));
  const anchor = createHash("sha256").update(ref.path).digest("hex");
  return {
    lines: lines.map((line, index) => ({ ...line, text: texts[index] })),
    href: `https://github.com/${reader.repo}/compare/${base}...${reader.commit}#diff-${anchor}${ref.from ? `R${from}-R${to}` : ""}`,
  };
}

/* ---------------------------------------------------------------- colours -- */

const lowlight = createLowlight(all);

/** File names and endings whose language is not simply the ending. @type {Record<string, string>} */
const LANGUAGES = {
  makefile: "makefile", gnumakefile: "makefile", mk: "makefile", dockerfile: "dockerfile", "cmakelists.txt": "cmake",
  s: "x86asm", asm: "x86asm", nasm: "x86asm", h: "c", mjs: "javascript", cjs: "javascript", jsx: "javascript", mts: "typescript", cts: "typescript",
  cs: "csharp", rs: "rust", py: "python", sh: "bash", zsh: "bash", ps1: "powershell", psm1: "powershell", toml: "ini",
  html: "xml", svg: "xml", csproj: "xml", yml: "yaml", md: "markdown", jsonc: "json", txt: "plaintext",
};

/** The highlighter's name for a path's language, or "plaintext". @param {string} path */
export function languageOf(path) {
  const name = posix.basename(path).toLowerCase();
  const ending = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : name;
  return knownLanguage(LANGUAGES[name] ?? LANGUAGES[ending] ?? ending);
}

/** @param {string} language */
export function knownLanguage(language) {
  const name = language.toLowerCase();
  return lowlight.registered(name) ? name : lowlight.registered(LANGUAGES[name] ?? "") ? LANGUAGES[name] : "plaintext";
}

/** The highlighter's many classes as the five kinds the design has colours for. */
const KINDS = [
  ["comment", /^hljs-(comment|quote|doctag)$/],
  ["string", /^hljs-(string|regexp|char|link|code)$/],
  ["number", /^hljs-(number|literal|symbol|bullet)$/],
  ["keyword", /^hljs-(keyword|built_in|type|meta|operator|selector-tag|tag|section|template-tag)$/],
  ["name", /^hljs-(title|name|function|class|attr|attribute|property|variable|selector-class|selector-id|selector-attr|selector-pseudo|params)$/],
];

/**
 * Code as lines of coloured words.
 *
 * @param {string} code
 * @param {string} language
 * @returns {Token[][]}
 */
export function highlight(code, language) {
  /** @type {Token[][]} */
  const lines = [[]];
  const walk = (/** @type {any} */ node, /** @type {string|undefined} */ kind) => {
    if (node.type === "text") {
      node.value.split("\n").forEach((/** @type {string} */ text, /** @type {number} */ index) => {
        if (index) lines.push([]);
        if (text) lines.at(-1)?.push({ text, ...(kind ? { kind } : {}) });
      });
      return;
    }
    const names = /** @type {string[]} */ (node.properties?.className ?? []);
    const own = KINDS.find(([, pattern]) => names.some((name) => /** @type {RegExp} */ (pattern).test(name)))?.[0];
    for (const child of node.children ?? []) walk(child, /** @type {string|undefined} */ (own) ?? kind);
  };
  walk(lowlight.highlight(knownLanguage(language), code), undefined);
  return lines;
}

/* ---------------------------------------------------------------- readers -- */

const SHA = /^[0-9a-f]{40}$/;
const REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;

/**
 * Files from GitHub, at the head of `branch` as it is now.
 *
 * @param {import("./github.mjs").GitHubClient} client
 * @param {string} repo
 * @param {string} branch
 * @returns {Promise<CodeReader>}
 */
export async function githubReader(client, repo, branch) {
  const commit = await client.commitSha(repo, branch);
  if (!commit) throw new Error(`${repo} has no branch ${branch}`);
  /** @type {boolean|undefined} */
  let open;
  const mayShow = async () => {
    open ??= (await client.repository(repo))?.private === false;
    if (!open) throw new NewsletterProblem(`${repo} is private, so its code cannot be shown`);
  };
  return {
    repo,
    commit,
    read: async (path, ref) => {
      await mayShow();
      return client.readFile(repo, path, ref ?? commit);
    },
    resolve: async (ref) => (REF.test(ref) && !ref.includes("..") ? client.commitSha(repo, ref) : undefined),
  };
}

/**
 * Files from a checkout, for the preview: as committed, which is what an email shows.
 *
 * @param {string} dir
 * @param {string} repo
 * @returns {CodeReader}
 */
export function localReader(dir, repo) {
  const git = (/** @type {string[]} */ ...args) => {
    try {
      return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 });
    } catch {
      return undefined;
    }
  };
  const resolve = async (/** @type {string} */ ref) => {
    const found = REF.test(ref) ? git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`)?.trim() : undefined;
    return found && SHA.test(found) ? found : undefined;
  };
  return {
    repo,
    commit: git("rev-parse", "HEAD")?.trim() ?? "HEAD",
    read: async (path, ref) => git("show", `${ref ?? "HEAD"}:${path}`),
    resolve,
  };
}
