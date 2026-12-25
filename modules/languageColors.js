const LANGUAGE_COLORS = {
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
  Zig: "#cf6f37"
};
const FALLBACK_COLORS = [
  "#8a8f98",
  "#9a7f6d",
  "#6f8a9a",
  "#8a6f8f",
  "#7f8a6f",
  "#7c87b0",
  "#6f9a8a",
  "#8f7f9a"
];
function hashName(name) {
  let hash = 2166136261;
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function languageColor(name) {
  const known = LANGUAGE_COLORS[name];
  if (known !== void 0) {
    return known;
  }
  const index = hashName(name) % FALLBACK_COLORS.length;
  return FALLBACK_COLORS[index] ?? "#8a8f98";
}
function hasCuratedColor(name) {
  return Object.prototype.hasOwnProperty.call(LANGUAGE_COLORS, name);
}
export {
  hasCuratedColor,
  languageColor
};
