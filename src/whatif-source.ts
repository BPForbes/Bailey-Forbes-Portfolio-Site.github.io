/**
 * Reading a project for the "What if" demo, in the visitor's own browser.
 *
 * A link is read straight from the git host's public API, so this site's server
 * fetches nothing and no address a visitor types ever reaches it. Only the hosts
 * below work: they let a web page read public projects. A dropped folder is read
 * in place. Loading a project reads its file names; a file is opened only when a
 * code change needs it. Nothing here writes, and nothing is stored.
 */
import { MAX_FILES, isSecretPath, isWalked, tidyPaths } from "./whatif-project.js";

export type HostId = "github" | "gitlab" | "bitbucket";

export interface RepoRef {
  readonly host: HostId;
  /** `owner/name`, or a deeper path on GitLab. */
  readonly path: string;
  readonly name: string;
}

export interface Project {
  readonly name: string;
  readonly paths: readonly string[];
  /** Files left out because they look like they hold secrets. */
  readonly secrets: number;
  /** The host or the folder had more than was read. */
  readonly partial: boolean;
  /** One of its files, or its first part when it is very long. Empty when it cannot be read. */
  readonly read: (path: string) => Promise<string>;
  /** How many files a request may open. A git host is asked for each one, a folder is not. */
  readonly opens: number;
}

/** A reading that failed, with words for the visitor. */
export class ReadError extends Error {}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const HOSTS: Readonly<Record<string, HostId>> = {
  "github.com": "github", "www.github.com": "github",
  "gitlab.com": "gitlab", "www.gitlab.com": "gitlab",
  "bitbucket.org": "bitbucket", "www.bitbucket.org": "bitbucket",
};
export const HOST_NAMES: Readonly<Record<HostId, string>> = { github: "GitHub", gitlab: "GitLab.com", bitbucket: "Bitbucket" };
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const TEXT_BYTES = 200_000;
const TIMEOUT_MS = 20_000;

/** The project a link names: a web address, `git@host:owner/name.git`, `ssh://`, `git://`, or no scheme at all. */
export function parseRepoLink(value: string): RepoRef | "unsupported" | undefined {
  const typed = value.trim();
  const scp = /^[\w.-]+@([\w.-]+):(?!\/)(\S+)$/.exec(typed);
  let host: string;
  let path: string;
  if (scp) {
    host = (scp[1] ?? "").toLowerCase();
    path = scp[2] ?? "";
  } else {
    let url: URL;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
    } catch {
      return undefined;
    }
    if (!["https:", "http:", "ssh:", "git:"].includes(url.protocol) || !url.hostname.includes(".")) return undefined;
    host = url.hostname.toLowerCase();
    path = url.pathname;
  }
  const id = Object.hasOwn(HOSTS, host) ? HOSTS[host] : undefined;
  if (id === undefined) return "unsupported";
  // GitLab puts its own pages after `/-/`, and its projects can sit in nested groups.
  let parts = (path.split("/-/")[0] ?? "").split("/").filter(Boolean);
  if (id !== "gitlab") parts = parts.slice(0, 2);
  const last = parts.at(-1)?.replace(/\.git$/, "");
  if (parts.length < 2 || last === undefined) return undefined;
  parts = [...parts.slice(0, -1), last];
  if (!parts.every((part) => SEGMENT.test(part) && !part.includes(".."))) return undefined;
  return { host: id, path: parts.join("/"), name: last };
}

async function get(fetcher: Fetch, url: string, host: HostId): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ReadError(`${HOST_NAMES[host]} did not answer. Check your connection, or drop the project’s folder instead.`);
  }
  if (response.ok) return response;
  if (response.status === 404 || response.status === 401) {
    throw new ReadError(`No public project was found at that link on ${HOST_NAMES[host]}. A private one can’t be read, but you can drop its folder.`);
  }
  if (response.status === 409) throw new ReadError("That repository is empty.");
  if (response.status === 403 || response.status === 429) {
    throw new ReadError(`${HOST_NAMES[host]} limits how often one address can read, and that limit is reached. Try again in an hour, or drop the project’s folder.`);
  }
  throw new ReadError(`${HOST_NAMES[host]} could not read that project just now. Try again, or drop the project’s folder.`);
}

const encodePath = (path: string): string => path.split("/").map(encodeURIComponent).join("/");
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : []);

interface Listing {
  readonly paths: string[];
  readonly partial: boolean;
  readonly rawUrl: (path: string) => string;
}

async function listGitHub(fetcher: Fetch, path: string): Promise<Listing> {
  const response = await get(fetcher, `https://api.github.com/repos/${path}/git/trees/HEAD?recursive=1`, "github");
  const body = (await response.json()) as { tree?: { path?: unknown; type?: unknown }[]; truncated?: unknown };
  return {
    paths: strings((body.tree ?? []).filter(({ type }) => type === "blob").map((each) => each.path)),
    partial: body.truncated === true,
    rawUrl: (file) => `https://raw.githubusercontent.com/${path}/HEAD/${encodePath(file)}`,
  };
}

/** GitLab and Bitbucket list a project in pages; this many are enough to see its shape. */
const MAX_PAGES = 10;

async function listGitLab(fetcher: Fetch, path: string): Promise<Listing> {
  const base = `https://gitlab.com/api/v4/projects/${encodeURIComponent(path)}/repository`;
  const paths: string[] = [];
  let page = "1";
  let read = 0;
  while (page !== "" && read < MAX_PAGES) {
    const response = await get(fetcher, `${base}/tree?recursive=true&per_page=100&page=${encodeURIComponent(page)}`, "gitlab");
    const body = (await response.json()) as { path?: unknown; type?: unknown }[];
    paths.push(...strings(body.filter(({ type }) => type === "blob").map((each) => each.path)));
    page = response.headers.get("x-next-page") ?? "";
    read += 1;
  }
  return { paths, partial: page !== "", rawUrl: (file) => `${base}/files/${encodeURIComponent(file)}/raw?ref=HEAD` };
}

async function listBitbucket(fetcher: Fetch, path: string): Promise<Listing> {
  const base = `https://api.bitbucket.org/2.0/repositories/${path}/src/HEAD/`;
  const paths: string[] = [];
  let next: string | undefined = `${base}?max_depth=6&pagelen=100&fields=next,values.path,values.type`;
  let read = 0;
  while (next !== undefined && read < MAX_PAGES) {
    const response = await get(fetcher, next, "bitbucket");
    const body = (await response.json()) as { values?: { path?: unknown; type?: unknown }[]; next?: unknown };
    paths.push(...strings((body.values ?? []).filter(({ type }) => type === "commit_file").map((each) => each.path)));
    // The next page is an address in the answer: follow it only on the same API.
    next = typeof body.next === "string" && body.next.startsWith("https://api.bitbucket.org/2.0/") ? body.next : undefined;
    read += 1;
  }
  return { paths, partial: next !== undefined, rawUrl: (file) => `${base}${encodePath(file)}` };
}

const LISTERS: Readonly<Record<HostId, (fetcher: Fetch, path: string) => Promise<Listing>>> = {
  github: listGitHub, gitlab: listGitLab, bitbucket: listBitbucket,
};

/** Code short enough to work on whole, or nothing: a cut file could not be given back complete. */
const usable = (text: string): string => (text.length > TEXT_BYTES || text.includes("\0") ? "" : text);

/** Open each file once, only when it is one of the project's own and holds no secret; one that will not open is empty. */
function reader(paths: readonly string[], open: (path: string) => Promise<string>): Project["read"] {
  const known = new Set(paths);
  const opened = new Map<string, Promise<string>>();
  return (path) => {
    if (!known.has(path) || isSecretPath(path)) return Promise.resolve("");
    const text = opened.get(path) ?? open(path).then(usable, () => "");
    opened.set(path, text);
    return text;
  };
}

export async function readRepo(ref: RepoRef, fetcher: Fetch = (url, init) => fetch(url, init)): Promise<Project> {
  const listing = await LISTERS[ref.host](fetcher, ref.path);
  const { paths, secrets } = tidyPaths(listing.paths);
  if (paths.length === 0) throw new ReadError("That repository has no files to read.");
  return {
    name: ref.name, paths, secrets, partial: listing.partial || listing.paths.length > MAX_FILES, opens: 12,
    read: reader(paths, async (path) => (await get(fetcher, listing.rawUrl(path), ref.host)).text()),
  };
}

/** A file in a chosen or dropped folder, by its path from that folder. */
export interface FolderFile {
  readonly path: string;
  readonly open: () => Promise<Blob>;
}

export function readFiles(name: string, files: readonly FolderFile[], partial = false): Project {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const { paths, secrets } = tidyPaths(byPath.keys());
  if (paths.length === 0) throw new ReadError("That folder has no project files in it.");
  return {
    name, paths, secrets, partial, opens: 200,
    read: reader(paths, async (path) => {
      const blob = await byPath.get(path)?.open();
      return blob === undefined || blob.size > TEXT_BYTES ? "" : blob.text();
    }),
  };
}

/** The files of an `<input webkitdirectory>`, with the folder's own name taken off each path. */
export function filesFromInput(list: Iterable<File>): { name: string; files: FolderFile[] } {
  let name = "";
  const files: FolderFile[] = [];
  for (const file of list) {
    const [folder, ...rest] = file.webkitRelativePath.split("/");
    if (folder === undefined || rest.length === 0) continue;
    name ||= folder;
    files.push({ path: rest.join("/"), open: () => Promise.resolve(file) });
  }
  return { name, files };
}

/** Walk a dropped folder, skipping what the tool's setup skips, so `node_modules` is never opened. */
export async function filesFromEntry(root: FileSystemDirectoryEntry): Promise<{ files: FolderFile[]; partial: boolean }> {
  const files: FolderFile[] = [];
  const queue: { entry: FileSystemDirectoryEntry; prefix: string }[] = [{ entry: root, prefix: "" }];
  while (queue.length > 0 && files.length < MAX_FILES) {
    const next = queue.shift();
    if (next === undefined) break;
    const reader = next.entry.createReader();
    // A reader hands over a folder in batches, and an empty one ends it.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject)).catch(() => []);
      if (batch.length === 0) break;
      for (const entry of batch) {
        const path = `${next.prefix}${entry.name}`;
        if (entry.isDirectory) {
          if (isWalked(`${path}/x`)) queue.push({ entry: entry as FileSystemDirectoryEntry, prefix: `${path}/` });
        } else {
          files.push({ path, open: () => new Promise((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)) });
        }
      }
    }
  }
  return { files, partial: queue.length > 0 };
}
