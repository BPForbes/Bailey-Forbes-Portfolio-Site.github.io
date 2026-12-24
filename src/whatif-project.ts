/**
 * The "What if" demo's reading of a project: which files count, which never do,
 * what the DevOps tool would detect, and the small snapshot a model may see.
 *
 * Pure functions, shared by the page (src/whatif.ts) and the demo Worker
 * (demo-worker/), which cleans whatever it is sent again with the same rules.
 * Everything here handles text from a stranger's project: it is only ever
 * measured, cut, redacted and shown as text.
 */
import { TOOL_LANGUAGES, type ToolLanguage } from "./whatif-languages.js";

/** Folders the tool's own setup never walks into (`SKIP_DIRS` in scripts/devops-setup.mjs). */
const SKIP_DIRS = new Set([
  ".git", "node_modules", "target", "dist", "build", ".venv", "venv", "__pycache__",
  ".devops", "devops-skill", ".claude", ".terraform", "vendor", "bin", "obj",
  ".next", ".cache", ".gradle", ".idea",
]);

/** How far down a project is read, and how many files are looked at (the tool's own cap). */
export const MAX_FILES = 20000;

export const LIMITS = {
  name: 80,
  paths: 160,
  path: 120,
  tree: 5000,
  texts: 5,
  readme: 3000,
  manifest: 1000,
} as const;

const SECRET_DIRS = new Set([".ssh", ".aws", ".gnupg", ".kube", ".docker", "secrets", "private-keys"]);
const SECRET_NAMES = new Set([
  ".npmrc", ".pypirc", ".netrc", "_netrc", ".git-credentials", ".htpasswd", ".pgpass", ".dockercfg",
  "credentials", "credentials.json", "client_secret.json", "service-account.json", "serviceaccountkey.json",
  "secrets.json", "secrets.yml", "secrets.yaml", "secrets.toml", "local.settings.json", "wp-config.php",
]);
const SECRET_ENDINGS = [
  ".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".kdbx", ".ppk", ".asc", ".gpg", ".ovpn",
  ".tfstate", ".tfstate.backup", ".tfvars", ".secret", ".secrets", ".token", ".mobileprovision",
];

/** Whether a path looks like it holds a secret. Such a file is not read, sent, or named to a model. */
export function isSecretPath(path: string): boolean {
  const parts = path.toLowerCase().split("/");
  const name = parts.at(-1) ?? "";
  if (parts.slice(0, -1).some((part) => SECRET_DIRS.has(part))) return true;
  if (name === ".env" || name.startsWith(".env.") || name.endsWith(".env") || name.startsWith(".dev.vars")) return true;
  if (SECRET_NAMES.has(name) || SECRET_ENDINGS.some((ending) => name.endsWith(ending))) return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)/.test(name)) return true;
  return /(^|[._-])(service[._-]?account|client[._-]?secret|private[._-]?key|credentials?)([._-].*)?\.(json|ya?ml|toml|ini|txt|cfg)$/.test(name);
}

/** Whether the tool's setup would look at this path at all. */
export function isWalked(path: string): boolean {
  const parts = path.split("/");
  return !parts.slice(0, -1).some((part) => SKIP_DIRS.has(part));
}

/** Text with nothing in it that could hide, reorder or break the words around it. */
export function plainText(value: unknown, max: number, lines = false): string {
  let text = typeof value === "string" ? value : "";
  text = text.normalize("NFC").replace(/\r\n?/g, "\n");
  text = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " ");
  // Zero-width, bidirectional and tag characters: invisible to a reader, not to a model.
  text = text.replace(/[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|[\u{e0000}-\u{e007f}]/gu, "");
  text = lines
    ? text.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n")
    : text.replace(/\s+/g, " ");
  return Array.from(text.trim()).slice(0, max).join("").trim();
}

const REDACTIONS: readonly (readonly [RegExp, string])[] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[removed]"],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[abprs]-[\w-]{10,}|sk-[\w-]{16,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|npm_[A-Za-z0-9]{30,})/g, "[removed]"],
  [/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, "[removed]"],
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, "$1"],
  [/((?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',;]{6,}/gi, "$1[removed]"],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"],
];

/** A file's text with keys, passwords and addresses taken out. */
export function redact(text: string): string {
  return REDACTIONS.reduce((clean, [pattern, by]) => clean.replace(pattern, by), text);
}

export interface DetectedLanguage {
  readonly id: string;
  readonly name: string;
  /** Files with one of its extensions. */
  readonly count: number;
  /** What it was recognised by. */
  readonly evidence: string;
  readonly checks: readonly string[];
}

function matchesFile(pattern: string, path: string): boolean {
  const name = path.split("/").at(-1) ?? "";
  return pattern.startsWith("*") ? name.endsWith(pattern.slice(1)) : name === pattern;
}

function detect(language: ToolLanguage, paths: readonly string[]): { hits: number; found: DetectedLanguage } | undefined {
  const evidence: string[] = [];
  for (const pattern of language.files ?? []) {
    const hit = paths.find((path) => matchesFile(pattern, path));
    if (hit !== undefined) evidence.push(hit);
  }
  for (const wanted of language.paths ?? []) {
    if (paths.some((path) => path === wanted || path.startsWith(`${wanted}/`))) evidence.push(wanted);
  }
  const count = paths.filter((path) => language.extensions?.some((ending) => path.endsWith(ending))).length;
  if (count > 0) evidence.push(`${count} ${count === 1 ? "file" : "files"}`);
  if (evidence.length === 0) return undefined;
  return {
    hits: evidence.length,
    found: { id: language.id, name: language.name, count, evidence: evidence.join(", "), checks: language.checks },
  };
}

/** The languages the tool would set the project up for, in the tool's own order. */
export function detectLanguages(paths: readonly string[]): DetectedLanguage[] {
  return TOOL_LANGUAGES.flatMap((language) => detect(language, paths) ?? [])
    .sort((a, b) => b.hits - a.hits || b.found.count - a.found.count || a.found.id.localeCompare(b.found.id))
    .map(({ found }) => found);
}

export interface ProjectFacts {
  readonly readme: string | undefined;
  readonly tests: number;
  readonly ci: boolean;
  readonly lockfile: boolean;
  /** Something here names dependencies. */
  readonly manifest: string | undefined;
  /** At least a tenth of it is pages, styles or components: people look at it in a browser. */
  readonly screens: boolean;
  /** The folder with the most source files, when the project has one. */
  readonly mainFolder: string | undefined;
}

const MANIFESTS = [
  "package.json", "Cargo.toml", "pyproject.toml", "requirements.txt", "go.mod", "pom.xml", "build.gradle",
  "build.gradle.kts", "Gemfile", "composer.json", "pubspec.yaml", "mix.exs", "Package.swift", "CMakeLists.txt",
  "Makefile", "deno.json", "setup.py", "build.sbt", "stack.yaml", "dune-project",
];
const LOCKFILES = new Set([
  "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock", "Cargo.lock",
  "poetry.lock", "uv.lock", "Pipfile.lock", "go.sum", "Gemfile.lock", "composer.lock", "pubspec.lock", "mix.lock",
  "Package.resolved", "gradle.lockfile", "packages.lock.json", "deno.lock",
]);
const NO_LOCK_NEEDED = new Set(["CMakeLists.txt", "Makefile", "pom.xml", "build.sbt", "dune-project"]);
const README = /^readme(\.(md|markdown|rst|txt|adoc))?$/i;
const depth = (path: string): number => path.split("/").length;
const nameOf = (path: string): string => path.split("/").at(-1) ?? "";

/** Shallow files first, then by name, so a cut list still shows the project's shape. */
function byDepth(paths: readonly string[]): string[] {
  return [...paths].sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : a > b ? 1 : 0));
}

const isTest = (path: string): boolean =>
  /(^|\/)(tests?|__tests__|specs?|e2e)\//i.test(path) || /(^test_|[._-](test|spec)s?\.|_test\.|Tests?\.\w+$)/.test(nameOf(path));

/** What the scripted sprint and the prompt say about a project, read from its file names alone. */
export function projectFacts(paths: readonly string[]): ProjectFacts {
  const ordered = byDepth(paths);
  const folders = new Map<string, number>();
  const sources = new Set(TOOL_LANGUAGES.filter(({ id }) => !["html", "css", "ci-workflows", "containers"].includes(id)).flatMap(({ extensions }) => extensions ?? []));
  for (const path of paths) {
    const folder = path.includes("/") ? path.slice(0, path.indexOf("/")) : undefined;
    if (folder === undefined || folder.startsWith(".") || isTest(path)) continue;
    if ([...sources].some((ending) => path.endsWith(ending))) folders.set(folder, (folders.get(folder) ?? 0) + 1);
  }
  return {
    readme: ordered.find((path) => depth(path) === 1 && README.test(path)),
    tests: paths.filter(isTest).length,
    ci: paths.some((path) => /^(\.github\/workflows\/|\.buildkite\/|\.gitlab-ci\.yml$|\.circleci\/|azure-pipelines\.yml$|bitbucket-pipelines\.yml$|Jenkinsfile$)/.test(path)),
    lockfile: paths.some((path) => LOCKFILES.has(nameOf(path))),
    manifest: ordered.find((path) => MANIFESTS.includes(nameOf(path)) && !NO_LOCK_NEEDED.has(nameOf(path))),
    screens: paths.filter((path) => /\.(html?|css|scss|tsx|jsx|vue|svelte)$/.test(path)).length * 10 >= paths.length,
    mainFolder: [...folders].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0],
  };
}

/** The few files whose words are worth reading: the README and the shallowest manifests. */
export function textsToRead(paths: readonly string[]): string[] {
  const ordered = byDepth(paths.filter((path) => !isSecretPath(path)));
  const readme = ordered.find((path) => depth(path) === 1 && README.test(path));
  const manifests = ordered.filter((path) => MANIFESTS.includes(nameOf(path)) && depth(path) <= 3).slice(0, LIMITS.texts - 1);
  return [...(readme === undefined ? [] : [readme]), ...manifests];
}

export interface ProjectText {
  readonly path: string;
  readonly text: string;
}

/** All that ever leaves the browser: names and a few short texts, cleaned and cut. */
export interface Snapshot {
  readonly name: string;
  readonly fileCount: number;
  readonly paths: readonly string[];
  readonly texts: readonly ProjectText[];
}

export interface TidyPaths {
  readonly paths: string[];
  /** Files left out because they look like they hold secrets. */
  readonly secrets: number;
}

/** The paths the demo works with: walked folders only, no secrets, no duplicates, capped. */
export function tidyPaths(raw: Iterable<string>): TidyPaths {
  const paths = new Set<string>();
  let secrets = 0;
  for (const path of raw) {
    if (paths.size >= MAX_FILES) break;
    if (path === "" || !isWalked(path)) continue;
    if (isSecretPath(path)) secrets += 1;
    else paths.add(path);
  }
  return { paths: [...paths], secrets };
}

export function buildSnapshot(name: string, paths: readonly string[], texts: readonly ProjectText[]): Snapshot {
  const kept: string[] = [];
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
    texts: texts
      .filter(({ path }) => !isSecretPath(path) && isWalked(path))
      .slice(0, LIMITS.texts)
      .map(({ path, text }) => ({
        path: plainText(path, LIMITS.path),
        text: plainText(redact(text), README.test(nameOf(path)) ? LIMITS.readme : LIMITS.manifest, true),
      }))
      .filter(({ text }) => text !== ""),
  };
}

/** A snapshot from the network, checked for shape and cleaned again; undefined when it is not one. */
export function parseSnapshot(value: unknown): Snapshot | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const { name, fileCount, paths, texts } = value as Record<string, unknown>;
  if (typeof name !== "string" || !Array.isArray(paths) || !Array.isArray(texts)) return undefined;
  if (paths.length === 0 || paths.length > LIMITS.paths || texts.length > LIMITS.texts) return undefined;
  if (!paths.every((path) => typeof path === "string")) return undefined;
  if (typeof fileCount !== "number" || !Number.isInteger(fileCount) || fileCount < paths.length || fileCount > MAX_FILES) return undefined;
  const parsed: ProjectText[] = [];
  for (const each of texts as unknown[]) {
    const { path, text } = (each ?? {}) as Record<string, unknown>;
    if (typeof path !== "string" || typeof text !== "string") return undefined;
    parsed.push({ path, text });
  }
  const snapshot = buildSnapshot(name, paths as string[], parsed);
  return snapshot.paths.length === 0 ? undefined : { ...snapshot, fileCount };
}
