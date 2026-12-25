/**
 * A small model of Flinstone's file commands: three files, one folder, and the
 * clusters of a FAT32 volume. No drawing here, so it can be tested as it is.
 *
 * The rules and every message are the shell's own (userland/command/cmd_*.c and
 * kernel/core/vfs/fat32_host_files.c, read at commit 152dacd and run once by
 * hand). Two things follow from them that are easy to get wrong:
 *   - a file that is stored again gets its new clusters before the old ones are
 *     given back;
 *   - free clusters are taken from the lowest number up, so a file can lie in
 *     pieces that are not side by side. The table says which one comes next.
 *
 * The file names and what is in the files are made up for the drawing.
 */
export const CLUSTER = 512;
export const CLUSTERS = 32;
export const FOLDER = "team";
/** Where the drawn shell is running. */
export const DESK = "/desk";

export interface Paper {
  readonly name: string;
  readonly bytes: number;
  /** How the file begins. */
  readonly lines: readonly string[];
}

export const PAPERS: readonly Paper[] = [
  { name: "plan.txt", bytes: 1900, lines: ["Plan for the week", "Mon  Oksana, disk", "Tue  Rashid, shell", "Wed  Ilse, tests"] },
  { name: "todo.txt", bytes: 300, lines: ["To do", "Call Linnea", "Book the lab", "Thank Anselm"] },
  { name: "timesheet.txt", bytes: 3100, lines: ["Hours this week", "Yuki       6", "Kwame      7", "Thandiwe   8"] },
];

export const VERBS = ["dir", "cat", "mv", "mkdir", "rmdir", "diskput", "diskget", "diskdel"] as const;
export type Verb = (typeof VERBS)[number];

/** What the table says about a cluster: free, the last of its file, or which one comes next. */
export type Link = "free" | "end" | number;
export interface Entry {
  readonly name: string;
  readonly file: number;
  readonly first: number;
}
export interface Desk {
  /** Whether the folder is there. */
  readonly folder: boolean;
  /** Which files are in the folder. The others are on the desk. */
  readonly inside: readonly boolean[];
  readonly table: readonly Link[];
  /** The list of files on the volume. */
  readonly root: readonly Entry[];
}
export interface Reply {
  readonly verb: Verb;
  /** The file it was about, or null. */
  readonly file: number | null;
  readonly ok: boolean;
  readonly desk: Desk;
  /** What the shell prints. */
  readonly out: readonly string[];
  /** The same in plain words, for the line below the drawing. */
  readonly note: string;
}

export const EMPTY: Desk = {
  folder: true,
  inside: PAPERS.map(() => false),
  table: new Array<Link>(CLUSTERS).fill("free"),
  root: [],
};

const paper = (file: number): Paper => PAPERS[file] ?? { name: "", bytes: 0, lines: [] };
export const clustersFor = (bytes: number): number => Math.ceil(bytes / CLUSTER);
const count = (n: number, word: string): string => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
export const pathOf = (desk: Desk, file: number): string => (desk.inside[file] ? `${FOLDER}/` : "") + paper(file).name;
export const entryOf = (desk: Desk, file: number): Entry | undefined => desk.root.find((entry) => entry.file === file);

/** The clusters of a file on the volume, in order, by following the table. */
export function chainOf(desk: Desk, file: number): number[] {
  const chain: number[] = [];
  let at: Link | undefined = entryOf(desk, file)?.first;
  while (typeof at === "number" && chain.length < CLUSTERS) {
    chain.push(at);
    at = desk.table[at];
  }
  return chain;
}

/**
 * The name a file gets on the volume: at most eight letters, a dot and three
 * more, in capitals. A longer one is cut to six and numbered: TIMESH~1.TXT.
 */
export function volumeName(name: string, taken: readonly string[]): string {
  const [base = "", ending = ""] = name.toUpperCase().split(".");
  if (base.length <= 8 && ending.length <= 3) return `${base}.${ending}`;
  for (let n = 1; n <= 9; n++) {
    const short = `${base.slice(0, 6)}~${n}.${ending.slice(0, 3)}`;
    if (!taken.includes(short)) return short;
  }
  throw new Error(`No name left for ${name}`);
}

/** The exact line to type for a command and a file, as things stand. */
export function lineFor(desk: Desk, verb: Verb, file: number): string {
  const path = pathOf(desk, file);
  const { name } = paper(file);
  const stored = entryOf(desk, file)?.name;
  switch (verb) {
    case "dir":
      return "dir";
    case "mkdir":
    case "rmdir":
      return `${verb} ${FOLDER}`;
    case "cat":
      return `cat ${path}`;
    case "mv":
      return `mv ${path} ${desk.inside[file] ? name : `${FOLDER}/${name}`}`;
    case "diskput":
      return `diskput ${path} ${stored ?? name}`;
    case "diskget":
      return `diskget ${stored ?? volumeName(name, [])} ${path}`;
    case "diskdel":
      return `diskdel ${stored ?? volumeName(name, [])}`;
  }
}

const named = (path: string | undefined): number => PAPERS.findIndex((one) => one.name === path?.replace(`${FOLDER}/`, ""));

/** Run one line. What it returns is new; the desk it was given is unchanged. */
export function run(desk: Desk, line: string): Reply {
  const [verb, first = "", second = ""] = line.split(" ") as [Verb, string?, string?];
  const reply = (ok: boolean, file: number | null, out: readonly string[], note: string, next: Partial<Desk> = {}): Reply => ({
    verb,
    file,
    ok,
    out,
    note,
    desk: { ...desk, ...next },
  });
  const freed = (table: Link[], chain: readonly number[]): Link[] => {
    for (const at of chain) table[at] = "free";
    return table;
  };

  switch (verb) {
    case "dir": {
      const there = first === FOLDER;
      if (there && !desk.folder) return reply(false, null, [`Cannot open '${DESK}/${FOLDER}'`], `There is no folder named ${FOLDER} yet. Make it with mkdir.`);
      const names = PAPERS.filter((_, file) => desk.inside[file] === there).map((one) => one.name);
      const folders = !there && desk.folder ? [FOLDER] : [];
      const list = [...names, ...folders].map((name) => `  ${name}`);
      const what = [count(names.length, "file"), ...(folders.length > 0 ? ["1 folder"] : [])].join(" and ");
      return reply(true, null, [`Files in '${DESK}${there ? `/${FOLDER}` : ""}':`, ...list], `dir lists what is in a folder. This one holds ${what}.`);
    }
    case "cat": {
      const file = named(first);
      return reply(true, file, paper(file).lines, `cat shows what is in a file. These are the first lines of ${paper(file).name}.`);
    }
    case "mkdir":
      if (desk.folder) return reply(false, null, ["mkdir: File exists"], `The folder ${FOLDER} is already there, so the shell makes no second one.`);
      return reply(true, null, [`Directory '${DESK}/${FOLDER}' created.`], "mkdir makes a new folder. It is empty.", { folder: true });
    case "rmdir": {
      const held = desk.inside.filter(Boolean).length;
      if (!desk.folder) return reply(false, null, ["rmdir: No such file or directory"], `There is no folder named ${FOLDER} to remove.`);
      if (held > 0)
        return reply(false, null, ["rmdir: Directory not empty"], `rmdir only removes an empty folder. Move ${held === 1 ? "the file" : `the ${held} files`} out first.`);
      return reply(true, null, [`Directory '${DESK}/${FOLDER}' removed.`], "rmdir removes an empty folder. mkdir makes it again.", { folder: false });
    }
    case "mv": {
      const file = named(first);
      const into = second.startsWith(`${FOLDER}/`);
      if (into && !desk.folder) return reply(false, file, ["mv: No such file or directory"], `There is no folder named ${FOLDER} yet. Make it with mkdir.`);
      return reply(
        true,
        file,
        [`Moved '${DESK}/${first}' to '${DESK}/${second}'`],
        `mv moves a file. ${paper(file).name} is now ${into ? `in ${FOLDER}` : "back on the desk"}.`,
        { inside: desk.inside.map((was, i) => (i === file ? into : was)) },
      );
    }
    case "diskput": {
      const file = named(first);
      const old = entryOf(desk, file);
      const name = old?.name === second ? second : volumeName(second, desk.root.map((entry) => entry.name));
      const need = clustersFor(paper(file).bytes);
      const free = desk.table.flatMap((link, at) => (link === "free" ? [at] : [])).slice(0, need);
      const [start] = free;
      if (start === undefined || free.length < need)
        return reply(false, file, ["diskput: failed (out of space, root directory full, or invalid name)."], "The volume has too few free clusters for this file.");
      const table = freed([...desk.table], chainOf(desk, file));
      free.forEach((at, i) => (table[at] = free[i + 1] ?? "end"));
      const size = `${count(paper(file).bytes, "byte")}`;
      return reply(
        true,
        file,
        [`diskput: stored ${DESK}/${first} on volume.`],
        `${size}, ${CLUSTER} to a cluster: ${need === 1 ? "even a small file takes 1 whole cluster" : `it takes ${count(need, "cluster")}`}. The volume calls it ${name}.`,
        { table, root: [...desk.root.filter((entry) => entry !== old), { name, file, first: start }] },
      );
    }
    case "diskget": {
      const entry = desk.root.find((one) => one.name === first);
      if (!entry) return reply(false, named(second), ["diskget: failed (file not found or I/O error)."], `${paper(named(second)).name} is not on the volume. Store it with diskput first.`);
      const pieces = chainOf(desk, entry.file).length;
      return reply(
        true,
        entry.file,
        [`diskget: wrote ${DESK}/${second}`],
        `diskget reads ${pieces === 1 ? "the cluster" : `the ${pieces} clusters in order`} and writes the file back. The copy on the volume stays.`,
      );
    }
    case "diskdel": {
      const entry = desk.root.find((one) => one.name === first);
      if (!entry) {
        const file = PAPERS.findIndex((one) => volumeName(one.name, []) === first);
        return reply(false, file, ["diskdel: failed (file not found or protected)."], `${first} is not on the volume, so there is nothing to delete.`);
      }
      const chain = chainOf(desk, entry.file);
      return reply(
        true,
        entry.file,
        [`diskdel: removed ${first} from volume.`],
        `${chain.length === 1 ? "Its cluster is" : `Its ${chain.length} clusters are`} free again. The paper in the folder is not touched.`,
        { table: freed([...desk.table], chain), root: desk.root.filter((one) => one !== entry) },
      );
    }
  }
}

/** Several lines, one after another. */
export const runAll = (desk: Desk, lines: readonly string[]): Desk => lines.reduce((now, line) => run(now, line).desk, desk);

/** How the drawing starts: a volume in use, where one file already lies in two parts. */
export const START: Desk = runAll(EMPTY, [
  "diskput plan.txt plan.txt",
  "diskput todo.txt todo.txt",
  "diskdel PLAN.TXT",
  "diskput timesheet.txt timesheet.txt",
]);

/**
 * What the desk does next when nobody is there. Only lines that work, never the
 * same command twice in a row, and rather something with the volume. The first
 * thing anybody sees is a file going onto the volume in pieces.
 */
export function idleLine(desk: Desk, last: Verb | null, random: () => number = Math.random): string {
  if (last === null) return lineFor(desk, "diskput", 0);
  const lines: string[] = [];
  const offer = (verb: Verb, file: number, times: number): void => {
    if (verb !== last) for (let i = 0; i < times; i++) lines.push(lineFor(desk, verb, file));
  };
  const stored = desk.root.length;
  PAPERS.forEach((_, file) => {
    offer("cat", file, 1);
    if (desk.folder) offer("mv", file, 1);
    if (!entryOf(desk, file)) offer("diskput", file, 4);
    else {
      offer("diskget", file, 1);
      if (stored > 1) offer("diskdel", file, 1);
    }
  });
  offer("dir", 0, 2);
  if (!desk.folder) offer("mkdir", 0, 9);
  else if (!desk.inside.some(Boolean)) offer("rmdir", 0, 1);
  return lines[Math.min(lines.length - 1, Math.floor(random() * lines.length))] ?? "dir";
}
