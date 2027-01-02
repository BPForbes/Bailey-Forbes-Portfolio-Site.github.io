/**
 * The single language -> colour table for the whole site.
 *
 * Colours live here rather than in generated data for two reasons: the
 * generated file is rewritten by a robot and should carry facts rather than
 * design decisions, and a palette change should be one edit rather than a
 * resync of every project.
 *
 * Not GitHub's Linguist palette, which clashes with this page. These were
 * chosen together: every colour holds 3:1 against the page in both themes, and
 * the languages that meet in one of this site's charts stay apart for a reader
 * with any common colour blindness as well as for everyone else.
 * tests/language-colours.test.mjs holds the table to both.
 */

/** Known languages, keyed exactly as GitHub Linguist names them. */
const LANGUAGE_COLORS: Readonly<Record<string, string>> = {
  Assembly: "#e8605b",
  C: "#7056c9",
  "C#": "#7853c5",
  "C++": "#b7376b",
  CSS: "#ba3661",
  "Firebase / REST": "#e45d84",
  Go: "#0090b5",
  HTML: "#e76250",
  Java: "#ac5107",
  JavaScript: "#046b96",
  Kotlin: "#7f51c1",
  Lua: "#5c6be0",
  Makefile: "#427819",
  Nix: "#7676ee",
  "Objective-C": "#438eff",
  PHP: "#6272b8",
  PowerShell: "#046b96",
  Python: "#0599ef",
  Ruby: "#c23b3b",
  Rust: "#e56636",
  SQL: "#0465af",
  Shell: "#4b8e0c",
  Svelte: "#ff3e00",
  Swift: "#F05138",
  TypeScript: "#3f93f7",
  Vue: "#22966a",
  Zig: "#cf6f37",
};

/**
 * Hues reserved for languages the table has never heard of.
 *
 * Chosen to sit in the same muted register as the curated colours, so an
 * unexpected language looks deliberate rather than broken. A new language must
 * never fail the build or render as a blank segment — it just gets one of these
 * until someone adds a real colour above.
 */
const FALLBACK_COLORS: readonly string[] = [
  "#8a8f98",
  "#9a7f6d",
  "#6f8a9a",
  "#8a6f8f",
  "#7f8a6f",
  "#7c87b0",
  "#6f9a8a",
  "#8f7f9a",
];

/**
 * Stable string hash (FNV-1a, 32-bit).
 *
 * Determinism is the point: the same language gets the same fallback colour on
 * every page and every build, so the bar and its legend always agree and a
 * rebuild never reshuffles the palette.
 */
function hashName(name: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Resolve a display colour for a language name.
 *
 * Always returns a colour — there is no failure mode here by design.
 */
export function languageColor(name: string): string {
  const known = LANGUAGE_COLORS[name];
  if (known !== undefined) {
    return known;
  }
  const index = hashName(name) % FALLBACK_COLORS.length;
  // noUncheckedIndexedAccess: the modulo keeps this in range, but prove it.
  return FALLBACK_COLORS[index] ?? "#8a8f98";
}

/** Whether a language has a curated colour, used only by tests and tooling. */
export function hasCuratedColor(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(LANGUAGE_COLORS, name);
}
