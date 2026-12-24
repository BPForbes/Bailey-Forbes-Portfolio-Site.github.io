import { MAX_FILES, isWalked, textsToRead, tidyPaths } from "./whatif-project.js";
class ReadError extends Error {
}
const HOSTS = {
  "github.com": "github",
  "www.github.com": "github",
  "gitlab.com": "gitlab",
  "www.gitlab.com": "gitlab",
  "bitbucket.org": "bitbucket",
  "www.bitbucket.org": "bitbucket"
};
const HOST_NAMES = { github: "GitHub", gitlab: "GitLab.com", bitbucket: "Bitbucket" };
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const TEXT_BYTES = 2e5;
const TIMEOUT_MS = 2e4;
function parseRepoLink(value) {
  const typed = value.trim();
  const scp = /^[\w.-]+@([\w.-]+):(?!\/)(\S+)$/.exec(typed);
  let host;
  let path;
  if (scp) {
    host = (scp[1] ?? "").toLowerCase();
    path = scp[2] ?? "";
  } else {
    let url;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
    } catch {
      return void 0;
    }
    if (!["https:", "http:", "ssh:", "git:"].includes(url.protocol) || !url.hostname.includes(".")) return void 0;
    host = url.hostname.toLowerCase();
    path = url.pathname;
  }
  const id = Object.hasOwn(HOSTS, host) ? HOSTS[host] : void 0;
  if (id === void 0) return "unsupported";
  let parts = (path.split("/-/")[0] ?? "").split("/").filter(Boolean);
  if (id !== "gitlab") parts = parts.slice(0, 2);
  const last = parts.at(-1)?.replace(/\.git$/, "");
  if (parts.length < 2 || last === void 0) return void 0;
  parts = [...parts.slice(0, -1), last];
  if (!parts.every((part) => SEGMENT.test(part) && !part.includes(".."))) return void 0;
  return { host: id, path: parts.join("/"), name: last };
}
async function get(fetcher, url, host) {
  let response;
  try {
    response = await fetcher(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ReadError(`${HOST_NAMES[host]} did not answer. Check your connection, or drop the project\u2019s folder instead.`);
  }
  if (response.ok) return response;
  if (response.status === 404 || response.status === 401) {
    throw new ReadError(`No public project was found at that link on ${HOST_NAMES[host]}. A private one can\u2019t be read, but you can drop its folder.`);
  }
  if (response.status === 409) throw new ReadError("That repository is empty.");
  if (response.status === 403 || response.status === 429) {
    throw new ReadError(`${HOST_NAMES[host]} limits how often one address can read, and that limit is reached. Try again in an hour, or drop the project\u2019s folder.`);
  }
  throw new ReadError(`${HOST_NAMES[host]} could not read that project just now. Try again, or drop the project\u2019s folder.`);
}
const encodePath = (path) => path.split("/").map(encodeURIComponent).join("/");
const strings = (value) => Array.isArray(value) ? value.filter((each) => typeof each === "string") : [];
async function listGitHub(fetcher, path) {
  const response = await get(fetcher, `https://api.github.com/repos/${path}/git/trees/HEAD?recursive=1`, "github");
  const body = await response.json();
  return {
    paths: strings((body.tree ?? []).filter(({ type }) => type === "blob").map((each) => each.path)),
    partial: body.truncated === true,
    rawUrl: (file) => `https://raw.githubusercontent.com/${path}/HEAD/${encodePath(file)}`
  };
}
const MAX_PAGES = 10;
async function listGitLab(fetcher, path) {
  const base = `https://gitlab.com/api/v4/projects/${encodeURIComponent(path)}/repository`;
  const paths = [];
  let page = "1";
  let read = 0;
  while (page !== "" && read < MAX_PAGES) {
    const response = await get(fetcher, `${base}/tree?recursive=true&per_page=100&page=${encodeURIComponent(page)}`, "gitlab");
    const body = await response.json();
    paths.push(...strings(body.filter(({ type }) => type === "blob").map((each) => each.path)));
    page = response.headers.get("x-next-page") ?? "";
    read += 1;
  }
  return { paths, partial: page !== "", rawUrl: (file) => `${base}/files/${encodeURIComponent(file)}/raw?ref=HEAD` };
}
async function listBitbucket(fetcher, path) {
  const base = `https://api.bitbucket.org/2.0/repositories/${path}/src/HEAD/`;
  const paths = [];
  let next = `${base}?max_depth=6&pagelen=100&fields=next,values.path,values.type`;
  let read = 0;
  while (next !== void 0 && read < MAX_PAGES) {
    const response = await get(fetcher, next, "bitbucket");
    const body = await response.json();
    paths.push(...strings((body.values ?? []).filter(({ type }) => type === "commit_file").map((each) => each.path)));
    next = typeof body.next === "string" && body.next.startsWith("https://api.bitbucket.org/2.0/") ? body.next : void 0;
    read += 1;
  }
  return { paths, partial: next !== void 0, rawUrl: (file) => `${base}${encodePath(file)}` };
}
const LISTERS = {
  github: listGitHub,
  gitlab: listGitLab,
  bitbucket: listBitbucket
};
async function readRepo(ref, fetcher = (url, init) => fetch(url, init)) {
  const listing = await LISTERS[ref.host](fetcher, ref.path);
  const { paths, secrets } = tidyPaths(listing.paths);
  if (paths.length === 0) throw new ReadError("That repository has no files to read.");
  const texts = await Promise.all(textsToRead(paths).map(async (path) => {
    try {
      const response = await get(fetcher, listing.rawUrl(path), ref.host);
      return { path, text: (await response.text()).slice(0, TEXT_BYTES) };
    } catch {
      return { path, text: "" };
    }
  }));
  return { name: ref.name, paths, texts: texts.filter(({ text }) => text !== ""), secrets, partial: listing.partial || listing.paths.length > MAX_FILES };
}
async function readFiles(name, files, partial = false) {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const { paths, secrets } = tidyPaths(byPath.keys());
  if (paths.length === 0) throw new ReadError("That folder has no project files in it.");
  const texts = await Promise.all(textsToRead(paths).map(async (path) => {
    try {
      const blob = await byPath.get(path)?.open();
      return { path, text: await blob?.slice(0, TEXT_BYTES).text() ?? "" };
    } catch {
      return { path, text: "" };
    }
  }));
  return { name, paths, texts: texts.filter(({ text }) => text !== ""), secrets, partial };
}
function filesFromInput(list) {
  let name = "";
  const files = [];
  for (const file of list) {
    const [folder, ...rest] = file.webkitRelativePath.split("/");
    if (folder === void 0 || rest.length === 0) continue;
    name ||= folder;
    files.push({ path: rest.join("/"), open: () => Promise.resolve(file) });
  }
  return { name, files };
}
async function filesFromEntry(root) {
  const files = [];
  const queue = [{ entry: root, prefix: "" }];
  while (queue.length > 0 && files.length < MAX_FILES) {
    const next = queue.shift();
    if (next === void 0) break;
    const reader = next.entry.createReader();
    for (; ; ) {
      const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject)).catch(() => []);
      if (batch.length === 0) break;
      for (const entry of batch) {
        const path = `${next.prefix}${entry.name}`;
        if (entry.isDirectory) {
          if (isWalked(`${path}/x`)) queue.push({ entry, prefix: `${path}/` });
        } else {
          files.push({ path, open: () => new Promise((resolve, reject) => entry.file(resolve, reject)) });
        }
      }
    }
  }
  return { files, partial: queue.length > 0 };
}
export {
  HOST_NAMES,
  ReadError,
  filesFromEntry,
  filesFromInput,
  parseRepoLink,
  readFiles,
  readRepo
};
