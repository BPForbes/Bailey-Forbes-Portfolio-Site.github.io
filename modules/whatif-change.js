import { TOOL_LANGUAGES } from "./whatif-languages.js";
import { isSecretPath, isTest, isWalked } from "./whatif-project.js";
const MAX_REQUEST = 400;
const MAX_PIECE = 3600;
const bytes = (text) => new TextEncoder().encode(text).length;
function cleanCode(text) {
  return text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "").replace(/[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|[\u{e0000}-\u{e007f}]/gu, "");
}
const TEXT_ENDINGS = /* @__PURE__ */ new Set([
  ...TOOL_LANGUAGES.flatMap(({ extensions }) => extensions ?? []),
  ".md",
  ".rst",
  ".txt",
  ".html",
  ".css",
  ".scss",
  ".sh",
  ".json",
  ".yml",
  ".yaml",
  ".toml",
  ".ini",
  ".cfg",
  ".xml",
  ".sql",
  ".vue",
  ".svelte",
  ".h"
]);
const TEXT_NAMES = /^(makefile|dockerfile|gemfile|rakefile|procfile|justfile|readme|license|cmakelists\.txt)$/i;
const NOT_WRITTEN = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|[\w.-]+\.lock|go\.sum)$|\.min\.|\.map$|\.generated\.|(^|\/)generated\//i;
function isEditable(path) {
  const name = path.split("/").at(-1) ?? "";
  const dot = name.lastIndexOf(".");
  return !NOT_WRITTEN.test(path) && (TEXT_NAMES.test(name) || dot >= 0 && TEXT_ENDINGS.has(name.slice(dot)));
}
const COMMON = new Set("the and for with that this from into when then than have has should would could can will please add make use used using change changes update updates create new code file files project app all any each every some also not but are was were its our your their them they want need".split(" "));
function wordsOf(text) {
  const parts = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const words = parts.filter((word) => word.length > 2 && !COMMON.has(word)).map((word) => word.length > 4 ? word.replace(/(?:ing|ed|es|s)$/, "") : word);
  return [...new Set(words)].filter((word) => word.length > 2);
}
const ENTRY = /^(main|index|app|lib|mod|server|cli)\./i;
function pathScore(path, asked, words) {
  const name = path.split("/").at(-1) ?? "";
  const lower = path.toLowerCase();
  let score = 0;
  if (asked.includes(lower)) score += 40;
  else if (name.includes(".") && asked.includes(name.toLowerCase())) score += 25;
  const inName = wordsOf(name);
  const inPath = wordsOf(path);
  for (const word of words) {
    if (inName.some((each) => each.startsWith(word) || word.startsWith(each))) score += 4;
    else if (inPath.some((each) => each.startsWith(word) || word.startsWith(each))) score += 1.5;
  }
  if (ENTRY.test(name)) score += 1;
  if (isTest(path) && !/\btests?\b/.test(asked)) score -= 2;
  if (/\.(md|rst|txt|json|ya?ml|toml|xml|lock)$/i.test(name) && !/readme|docs?\b|config|depend/.test(asked)) score -= 1.5;
  return score - path.split("/").length * 0.1;
}
function rankPaths(request, paths, most) {
  const asked = request.toLowerCase();
  const words = wordsOf(request);
  return paths.filter((path) => isEditable(path) && !isSecretPath(path) && isWalked(path)).map((path) => ({ path, score: pathScore(path, asked, words) })).sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : 1)).slice(0, most).map(({ path }) => path);
}
function weigh(words, texts) {
  return new Map(words.map((word) => [word, Math.log(1 + texts.length / (1 + texts.filter((text) => text.includes(word)).length))]));
}
const scoreLine = (line, weights) => {
  const lower = line.toLowerCase();
  let score = 0;
  for (const [word, weight] of weights) if (lower.includes(word)) score += weight;
  return score;
};
const toLines = (text) => {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
};
function bestStretch(lines, weights, most) {
  const totals = (values) => {
    const all = [0];
    for (const value of values) all.push((all.at(-1) ?? 0) + value);
    return all;
  };
  const scores = totals(lines.map((line) => scoreLine(line, weights)));
  const sizes = totals(lines.map((line) => bytes(line) + 1));
  const sum = (all, from2, to2) => (all[to2] ?? 0) - (all[from2] ?? 0);
  const best = (edges) => {
    let found = { from: edges[0] ?? 0, to: edges[0] ?? 0, score: -1 };
    let first = 0;
    for (let last = 1; last < edges.length; last += 1) {
      while (first < last && sum(sizes, edges[first] ?? 0, edges[last] ?? 0) > most) first += 1;
      let [a, b] = [first, last];
      while (a < b - 1 && sum(scores, edges[a] ?? 0, edges[a + 1] ?? 0) === 0) a += 1;
      while (a < b - 1 && sum(scores, edges[b - 1] ?? 0, edges[b] ?? 0) === 0) b -= 1;
      const score = sum(scores, edges[a] ?? 0, edges[b] ?? 0);
      if (a < b && score > found.score) found = { from: edges[a] ?? 0, to: edges[b] ?? 0, score };
    }
    return found;
  };
  const starts = lines.flatMap((line, at) => at === 0 || (lines[at - 1] ?? "").trim() === "" && /^\S/.test(line) ? [at] : []);
  const blocks = best([...starts, lines.length]);
  const run = best(Array.from({ length: lines.length + 1 }, (_, at) => at));
  let { from, to } = blocks.score * 1.5 >= run.score && blocks.score > 0 ? blocks : run;
  if (from === run.from && to === run.to) {
    let size = sum(sizes, from, to);
    for (let grown = true; grown && to - from < 60; ) {
      grown = false;
      for (const at of [from - 1, to]) {
        const add = sum(sizes, at, at + 1);
        if (at < 0 || at >= lines.length || size + add > most) continue;
        size += add;
        if (at < from) from = at;
        else to = at + 1;
        grown = true;
      }
    }
  }
  while (from < to - 1 && (lines[from] ?? "").trim() === "") from += 1;
  while (from < to - 1 && (lines[to - 1] ?? "").trim() === "") to -= 1;
  return { from, to };
}
function choosePieces(request, opened, most) {
  const words = wordsOf(request);
  const files = opened.map(({ path, text }) => ({ path, source: cleanCode(text) })).filter(({ source }) => source.trim() !== "");
  const lowered = files.map(({ source }) => source.toLowerCase());
  const weights = weigh(words, lowered);
  const ranked = files.map(({ path, source }, at) => {
    const lower = lowered[at] ?? "";
    let score = pathScore(path, request.toLowerCase(), words);
    for (const [word, weight] of weights) score += Math.min(3, lower.split(word).length - 1) * weight;
    return { path, source, score };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0]?.score ?? 0;
  return ranked.filter(({ score }, at) => at === 0 || score >= best * 0.6).slice(0, most).flatMap(({ path, source }) => {
    const lines = toLines(source);
    const { from, to } = bestStretch(lines, weights, MAX_PIECE);
    const piece = { path, source, start: from + 1, lines: lines.slice(from, to) };
    return from === to || bytes(piece.lines.join("\n")) > MAX_PIECE ? [] : [piece];
  });
}
const SKIPPED = /^\s*(?:\/\/|#|\/\*|<!--|--|;|\*)?\s*(?:\.{3}|…|\(?(?:the )?rest of|(?:your |other )?existing code|unchanged)/i;
const indentOf = (line) => /^\s*/.exec(line)?.[0] ?? "";
function readRewrite(answer, piece) {
  const text = cleanCode(answer);
  const opened = /^[ \t]*(`{3,}|~{3,})[^\n]*\n/m.exec(text);
  if (!opened) return "unusable";
  const rest = text.slice(opened.index + opened[0].length);
  const closed = new RegExp(`^[ \\t]*${opened[1]}[ \\t]*$`, "m").exec(rest);
  if (!closed) return "cut";
  let lines = rest.slice(0, closed.index).replace(/^(?:[ \t]*\n)+/, "").trimEnd().split("\n");
  const was = piece.lines;
  const lost = indentOf(was[0] ?? "");
  if (lost !== "" && indentOf(lines[0] ?? "") === "" && (lines[0] ?? "").trim() !== "") lines = lines.map((line) => line === "" ? line : lost + line);
  if (lines.join("\n") === was.join("\n")) return "same";
  const known = new Set(was.map((line) => line.trim()).filter(Boolean));
  if (lines.some((line) => SKIPPED.test(line) && !known.has(line.trim()))) return "unusable";
  const kept = new Set(lines.map((line) => line.trim()));
  if ([...known].filter((line) => kept.has(line)).length < known.size * 0.4) return "unusable";
  return lines;
}
function compare(was, is) {
  let head = 0;
  while (head < was.length && head < is.length && was[head] === is[head]) head += 1;
  let tail = 0;
  while (tail < was.length - head && tail < is.length - head && was.at(-1 - tail) === is.at(-1 - tail)) tail += 1;
  const row = (kind) => (text) => ({ kind, text });
  const a = was.slice(head, was.length - tail);
  const b = is.slice(head, is.length - tail);
  const middle = [];
  if (a.length * b.length > 9e4) middle.push(...a.map(row("old")), ...b.map(row("new")));
  else {
    const long = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    const at = (x2, y2) => long[x2]?.[y2] ?? 0;
    for (let x2 = a.length - 1; x2 >= 0; x2 -= 1) {
      for (let y2 = b.length - 1; y2 >= 0; y2 -= 1) {
        const line = long[x2];
        if (line) line[y2] = a[x2] === b[y2] ? at(x2 + 1, y2 + 1) + 1 : Math.max(at(x2 + 1, y2), at(x2, y2 + 1));
      }
    }
    let x = 0;
    let y = 0;
    while (x < a.length || y < b.length) {
      if (x < a.length && y < b.length && a[x] === b[y]) {
        middle.push({ kind: "same", text: a[x] ?? "" });
        x += 1;
        y += 1;
      } else if (y >= b.length || x < a.length && at(x + 1, y) >= at(x, y + 1)) {
        middle.push({ kind: "old", text: a[x] ?? "" });
        x += 1;
      } else {
        middle.push({ kind: "new", text: b[y] ?? "" });
        y += 1;
      }
    }
  }
  return [...was.slice(0, head).map(row("same")), ...middle, ...was.slice(was.length - tail).map(row("same"))];
}
const AROUND = 3;
function hunksOf(rows) {
  const near = rows.map((_, at) => rows.slice(Math.max(0, at - AROUND), at + AROUND + 1).some(({ kind }) => kind !== "same"));
  const hunks = [];
  let before = 1;
  let after = 1;
  let open;
  rows.forEach((row, at) => {
    if (near[at]) {
      if (!open) hunks.push(open = { before, after, rows: [] });
      open.rows.push(row);
    } else open = void 0;
    if (row.kind !== "new") before += 1;
    if (row.kind !== "old") after += 1;
  });
  return hunks;
}
function changeFile({ path, source, start, lines }, rewrite) {
  const all = toLines(source);
  const same = (text) => ({ kind: "same", text });
  const rows = [
    ...all.slice(0, start - 1).map(same),
    ...compare(lines, rewrite),
    ...all.slice(start - 1 + lines.length).map(same)
  ];
  const after = rows.filter(({ kind }) => kind !== "old").map(({ text }) => text).join("\n");
  return {
    path,
    after: source.endsWith("\n") ? `${after}
` : after,
    hunks: hunksOf(rows),
    added: rows.filter(({ kind }) => kind === "new").length,
    removed: rows.filter(({ kind }) => kind === "old").length
  };
}
const SIGN = { same: " ", old: "-", new: "+" };
function asPatch(files) {
  return files.map(({ path, hunks }) => [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    ...hunks.flatMap(({ before, after, rows }) => {
      const count = (skip) => rows.filter(({ kind }) => kind !== skip).length;
      return [`@@ -${before},${count("new")} +${after},${count("old")} @@`, ...rows.map(({ kind, text }) => `${SIGN[kind]}${text}`)];
    }),
    ""
  ].join("\n")).join("");
}
export {
  MAX_PIECE,
  MAX_REQUEST,
  asPatch,
  changeFile,
  choosePieces,
  cleanCode,
  isEditable,
  rankPaths,
  readRewrite,
  wordsOf
};
