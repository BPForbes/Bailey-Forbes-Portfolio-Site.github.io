import { TOOL_LANGUAGES } from "./whatif-languages.js";
const SKIP_DIRS = /* @__PURE__ */ new Set([
  ".git",
  "node_modules",
  "target",
  "dist",
  "build",
  ".venv",
  "venv",
  "__pycache__",
  ".devops",
  "devops-skill",
  ".claude",
  ".terraform",
  "vendor",
  "bin",
  "obj",
  ".next",
  ".cache",
  ".gradle",
  ".idea"
]);
const MAX_FILES = 2e4;
const LIMITS = {
  name: 80,
  paths: 160,
  path: 120,
  tree: 5e3,
  texts: 5,
  readme: 3e3,
  manifest: 1e3
};
const SECRET_DIRS = /* @__PURE__ */ new Set([".ssh", ".aws", ".gnupg", ".kube", ".docker", "secrets", "private-keys"]);
const SECRET_NAMES = /* @__PURE__ */ new Set([
  ".npmrc",
  ".pypirc",
  ".netrc",
  "_netrc",
  ".git-credentials",
  ".htpasswd",
  ".pgpass",
  ".dockercfg",
  "credentials",
  "credentials.json",
  "client_secret.json",
  "service-account.json",
  "serviceaccountkey.json",
  "secrets.json",
  "secrets.yml",
  "secrets.yaml",
  "secrets.toml",
  "local.settings.json",
  "wp-config.php"
]);
const SECRET_ENDINGS = [
  ".pem",
  ".key",
  ".p12",
  ".pfx",
  ".jks",
  ".keystore",
  ".kdbx",
  ".ppk",
  ".asc",
  ".gpg",
  ".ovpn",
  ".tfstate",
  ".tfstate.backup",
  ".tfvars",
  ".secret",
  ".secrets",
  ".token",
  ".mobileprovision"
];
function isSecretPath(path) {
  const parts = path.toLowerCase().split("/");
  const name = parts.at(-1) ?? "";
  if (parts.slice(0, -1).some((part) => SECRET_DIRS.has(part))) return true;
  if (name === ".env" || name.startsWith(".env.") || name.endsWith(".env") || name.startsWith(".dev.vars")) return true;
  if (SECRET_NAMES.has(name) || SECRET_ENDINGS.some((ending) => name.endsWith(ending))) return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)/.test(name)) return true;
  return /(^|[._-])(service[._-]?account|client[._-]?secret|private[._-]?key|credentials?)([._-].*)?\.(json|ya?ml|toml|ini|txt|cfg)$/.test(name);
}
function isWalked(path) {
  const parts = path.split("/");
  return !parts.slice(0, -1).some((part) => SKIP_DIRS.has(part));
}
function plainText(value, max, lines = false) {
  let text = typeof value === "string" ? value : "";
  text = text.normalize("NFC").replace(/\r\n?/g, "\n");
  text = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " ");
  text = text.replace(/[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|[\u{e0000}-\u{e007f}]/gu, "");
  text = lines ? text.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n") : text.replace(/\s+/g, " ");
  return Array.from(text.trim()).slice(0, max).join("").trim();
}
const REDACTIONS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[removed]"],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[abprs]-[\w-]{10,}|sk-[\w-]{16,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|npm_[A-Za-z0-9]{30,})/g, "[removed]"],
  [/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, "[removed]"],
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, "$1"],
  [/((?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',;]{6,}/gi, "$1[removed]"],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"]
];
function redact(text) {
  return REDACTIONS.reduce((clean, [pattern, by]) => clean.replace(pattern, by), text);
}
function matchesFile(pattern, path) {
  const name = path.split("/").at(-1) ?? "";
  return pattern.startsWith("*") ? name.endsWith(pattern.slice(1)) : name === pattern;
}
function detect(language, paths) {
  const evidence = [];
  for (const pattern of language.files ?? []) {
    const hit = paths.find((path) => matchesFile(pattern, path));
    if (hit !== void 0) evidence.push(hit);
  }
  for (const wanted of language.paths ?? []) {
    if (paths.some((path) => path === wanted || path.startsWith(`${wanted}/`))) evidence.push(wanted);
  }
  const count = paths.filter((path) => language.extensions?.some((ending) => path.endsWith(ending))).length;
  if (count > 0) evidence.push(`${count} ${count === 1 ? "file" : "files"}`);
  if (evidence.length === 0) return void 0;
  return {
    hits: evidence.length,
    found: { id: language.id, name: language.name, count, evidence: evidence.join(", "), checks: language.checks }
  };
}
function detectLanguages(paths) {
  return TOOL_LANGUAGES.flatMap((language) => detect(language, paths) ?? []).sort((a, b) => b.hits - a.hits || b.found.count - a.found.count || a.found.id.localeCompare(b.found.id)).map(({ found }) => found);
}
const MANIFESTS = [
  "package.json",
  "Cargo.toml",
  "pyproject.toml",
  "requirements.txt",
  "go.mod",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "Gemfile",
  "composer.json",
  "pubspec.yaml",
  "mix.exs",
  "Package.swift",
  "CMakeLists.txt",
  "Makefile",
  "deno.json",
  "setup.py",
  "build.sbt",
  "stack.yaml",
  "dune-project"
];
const LOCKFILES = /* @__PURE__ */ new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "bun.lock",
  "Cargo.lock",
  "poetry.lock",
  "uv.lock",
  "Pipfile.lock",
  "go.sum",
  "Gemfile.lock",
  "composer.lock",
  "pubspec.lock",
  "mix.lock",
  "Package.resolved",
  "gradle.lockfile",
  "packages.lock.json",
  "deno.lock"
]);
const NO_LOCK_NEEDED = /* @__PURE__ */ new Set(["CMakeLists.txt", "Makefile", "pom.xml", "build.sbt", "dune-project"]);
const README = /^readme(\.(md|markdown|rst|txt|adoc))?$/i;
const depth = (path) => path.split("/").length;
const nameOf = (path) => path.split("/").at(-1) ?? "";
function byDepth(paths) {
  return [...paths].sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : a > b ? 1 : 0));
}
const isTest = (path) => /(^|\/)(tests?|__tests__|specs?|e2e)\//i.test(path) || /(^test_|[._-](test|spec)s?\.|_test\.|Tests?\.\w+$)/.test(nameOf(path));
function projectFacts(paths) {
  const ordered = byDepth(paths);
  const folders = /* @__PURE__ */ new Map();
  const sources = new Set(TOOL_LANGUAGES.filter(({ id }) => !["html", "css", "ci-workflows", "containers"].includes(id)).flatMap(({ extensions }) => extensions ?? []));
  for (const path of paths) {
    const folder = path.includes("/") ? path.slice(0, path.indexOf("/")) : void 0;
    if (folder === void 0 || folder.startsWith(".") || isTest(path)) continue;
    if ([...sources].some((ending) => path.endsWith(ending))) folders.set(folder, (folders.get(folder) ?? 0) + 1);
  }
  return {
    readme: ordered.find((path) => depth(path) === 1 && README.test(path)),
    tests: paths.filter(isTest).length,
    ci: paths.some((path) => /^(\.github\/workflows\/|\.buildkite\/|\.gitlab-ci\.yml$|\.circleci\/|azure-pipelines\.yml$|bitbucket-pipelines\.yml$|Jenkinsfile$)/.test(path)),
    lockfile: paths.some((path) => LOCKFILES.has(nameOf(path))),
    manifest: ordered.find((path) => MANIFESTS.includes(nameOf(path)) && !NO_LOCK_NEEDED.has(nameOf(path))),
    screens: paths.filter((path) => /\.(html?|css|scss|tsx|jsx|vue|svelte)$/.test(path)).length * 10 >= paths.length,
    mainFolder: [...folders].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0]
  };
}
function textsToRead(paths) {
  const ordered = byDepth(paths.filter((path) => !isSecretPath(path)));
  const readme = ordered.find((path) => depth(path) === 1 && README.test(path));
  const manifests = ordered.filter((path) => MANIFESTS.includes(nameOf(path)) && depth(path) <= 3).slice(0, LIMITS.texts - 1);
  return [...readme === void 0 ? [] : [readme], ...manifests];
}
function tidyPaths(raw) {
  const paths = /* @__PURE__ */ new Set();
  let secrets = 0;
  for (const path of raw) {
    if (paths.size >= MAX_FILES) break;
    if (path === "" || !isWalked(path)) continue;
    if (isSecretPath(path)) secrets += 1;
    else paths.add(path);
  }
  return { paths: [...paths], secrets };
}
function buildSnapshot(name, paths, texts) {
  const kept = [];
  let size = 0;
  for (const path of byDepth(paths.filter((each) => isWalked(each) && !isSecretPath(each)))) {
    const clean = plainText(path, LIMITS.path);
    if (clean === "" || kept.length >= LIMITS.paths || size + clean.length + 1 > LIMITS.tree) break;
    kept.push(clean);
    size += clean.length + 1;
  }
  return {
    name: plainText(redact(name), LIMITS.name) || "This project",
    fileCount: paths.length,
    paths: kept,
    texts: texts.filter(({ path }) => !isSecretPath(path) && isWalked(path)).slice(0, LIMITS.texts).map(({ path, text }) => ({
      path: plainText(path, LIMITS.path),
      text: plainText(redact(text), README.test(nameOf(path)) ? LIMITS.readme : LIMITS.manifest, true)
    })).filter(({ text }) => text !== "")
  };
}
function parseSnapshot(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
  const { name, fileCount, paths, texts } = value;
  if (typeof name !== "string" || !Array.isArray(paths) || !Array.isArray(texts)) return void 0;
  if (paths.length === 0 || paths.length > LIMITS.paths || texts.length > LIMITS.texts) return void 0;
  if (!paths.every((path) => typeof path === "string")) return void 0;
  if (typeof fileCount !== "number" || !Number.isInteger(fileCount) || fileCount < paths.length || fileCount > MAX_FILES) return void 0;
  const parsed = [];
  for (const each of texts) {
    const { path, text } = each ?? {};
    if (typeof path !== "string" || typeof text !== "string") return void 0;
    parsed.push({ path, text });
  }
  const snapshot = buildSnapshot(name, paths, parsed);
  return snapshot.paths.length === 0 ? void 0 : { ...snapshot, fileCount };
}
export {
  LIMITS,
  MAX_FILES,
  buildSnapshot,
  detectLanguages,
  isSecretPath,
  isWalked,
  parseSnapshot,
  plainText,
  projectFacts,
  redact,
  textsToRead,
  tidyPaths
};
