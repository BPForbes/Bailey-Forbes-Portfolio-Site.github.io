/**
 * The "What if" demo's reading of a project: which files count, which never do,
 * and what the DevOps tool would detect.
 *
 * Pure functions. Everything here handles text from a stranger's project: it is
 * only ever measured, cut and shown as text.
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

/** The most characters of a project's name. */
export const MAX_NAME = 80;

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

/** Whether a path looks like it holds a secret. Such a file is never opened. */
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
export function plainText(value: unknown, max: number): string {
  let text = typeof value === "string" ? value.normalize("NFC") : "";
  text = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " ");
  // Zero-width, bidirectional and tag characters: invisible to a reader, and able to disguise a name.
  text = text.replace(/[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|[\u{e0000}-\u{e007f}]/gu, "");
  return Array.from(text.replace(/\s+/g, " ").trim()).slice(0, max).join("").trim();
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

export const isTest = (path: string): boolean =>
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

export interface ProjectText {
  readonly path: string;
  readonly text: string;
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
