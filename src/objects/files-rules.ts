/**
 * A small model of Flinstone's two kinds of storage: three papers in two
 * folders, and the clusters of a FAT32 volume. The drawing calls a cluster a
 * block. No drawing here, so it can be tested as it is.
 *
 * The rules are those of kernel/core/vfs/fat32_host_files.c, read at commit
 * 152dacd. Three things follow from them that are easy to get wrong:
 *   - what goes onto the volume is a copy, so the paper stays in its folder;
 *   - a file that is stored again gets its new clusters before the old ones are
 *     given back;
 *   - free clusters are taken from the lowest number up, so a file can lie in
 *     pieces that are not side by side. The table says which one comes next.
 *
 * The file names and sizes are made up for the drawing. Every name fits the
 * volume's own limit of eight letters, a dot and three more. That matters: a
 * longer name is cut and numbered, and storing such a file again adds a second
 * copy with the next number, where a short name is replaced.
 */
export const CLUSTER = 512;
export const CLUSTERS = 32;
/** The two folders, in the order they stand. */
export const FOLDERS = ["desk", "team"] as const;

export interface Paper {
  readonly name: string;
  readonly bytes: number;
}

export const PAPERS: readonly Paper[] = [
  { name: "plan.txt", bytes: 1900 },
  { name: "todo.txt", bytes: 300 },
  { name: "schedule.txt", bytes: 3100 },
];

export const ACTS = ["move", "store", "free"] as const;
export type Act = (typeof ACTS)[number];

/** What the table says about a cluster: free, the last of its file, or which one comes next. */
export type Link = "free" | "end" | number;
export interface Entry {
  readonly name: string;
  readonly file: number;
  readonly first: number;
}
export interface Desk {
  /** Which papers are in the team folder. The others are in the desk folder. */
  readonly inside: readonly boolean[];
  readonly table: readonly Link[];
  /** The list of files on the volume. */
  readonly root: readonly Entry[];
}
export interface Reply {
  readonly act: Act;
  readonly file: number;
  readonly ok: boolean;
  readonly desk: Desk;
  /** What happened, for the line below the drawing. */
  readonly note: string;
}

export const EMPTY: Desk = {
  inside: PAPERS.map(() => false),
  table: new Array<Link>(CLUSTERS).fill("free"),
  root: [],
};

const paper = (file: number): Paper => PAPERS[file] ?? { name: "", bytes: 0 };
export const clustersFor = (bytes: number): number => Math.ceil(bytes / CLUSTER);
export const count = (n: number, word: string): string => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
export const folderOf = (desk: Desk, file: number): string => FOLDERS[desk.inside[file] ? 1 : 0];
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

/** The clusters a paper would get if it were stored now: the lowest free ones. Too few, and it gets none. */
export function placeFor(desk: Desk, file: number): number[] {
  const need = clustersFor(paper(file).bytes);
  const free = desk.table.flatMap((link, at) => (link === "free" ? [at] : []));
  return free.length < need ? [] : free.slice(0, need);
}

/** Do one thing with one paper. The desk it is given is unchanged; the answer holds the new one. */
export function perform(desk: Desk, act: Act, file: number): Reply {
  const { name, bytes } = paper(file);
  const entry = entryOf(desk, file);
  const chain = chainOf(desk, file);
  const reply = (ok: boolean, note: string, next: Partial<Desk> = {}): Reply => ({ act, file, ok, note, desk: { ...desk, ...next } });
  const freed = (): Link[] => desk.table.map((link, at) => (chain.includes(at) ? "free" : link));

  switch (act) {
    case "move": {
      const inside = desk.inside.map((was, other) => (other === file ? !was : was));
      const stays = entry ? " Its copy on the volume does not change." : "";
      return reply(true, `${name} is now in the ${FOLDERS[inside[file] ? 1 : 0]} folder.${stays}`, { inside });
    }
    case "store": {
      const place = placeFor(desk, file);
      const [first] = place;
      if (first === undefined) return reply(false, `The volume has too few free blocks for ${name}.`);
      const table = freed();
      place.forEach((at, i) => (table[at] = place[i + 1] ?? "end"));
      const stored = name.toUpperCase();
      const blocks = count(place.length, "block");
      const root = [...desk.root.filter((one) => one !== entry), { name: stored, file, first }];
      if (entry) return reply(true, `${name} is stored again. The new copy was written first. Then the old ${place.length === 1 ? "block" : "blocks"} became free.`, { table, root });
      const takes = place.length === 1 ? `Even so, it takes a whole block of ${CLUSTER}.` : `That takes ${blocks} of ${CLUSTER}.`;
      return reply(true, `${name} is ${count(bytes, "byte")}. ${takes} This is a copy: the paper stays in its folder.`, { table, root });
    }
    case "free": {
      if (!entry) return reply(false, `${name} is not on the volume.`);
      const blocks = chain.length === 1 ? "The block" : `The ${chain.length} blocks`;
      return reply(true, `${blocks} of ${entry.name} ${chain.length === 1 ? "is" : "are"} free again. The paper is still in the ${folderOf(desk, file)} folder.`, {
        table: freed(),
        root: desk.root.filter((one) => one !== entry),
      });
    }
  }
}

/** What a folder holds, or the volume, in words. */
export function describe(desk: Desk, what: (typeof FOLDERS)[number] | "volume"): string {
  if (what === "volume") {
    const used = desk.table.filter((link) => link !== "free").length;
    return `The volume holds ${count(desk.root.length, "file")}. ${used} of its ${CLUSTERS} blocks are in use.`;
  }
  const names = PAPERS.filter((_, file) => folderOf(desk, file) === what).map((one) => one.name);
  if (names.length === 0) return `The ${what} folder is empty.`;
  return `The ${what} folder holds ${count(names.length, "paper")}: ${names.join(", ")}.`;
}

/** Several things, one after another. */
export const performAll = (desk: Desk, acts: ReadonlyArray<readonly [Act, number]>): Desk =>
  acts.reduce((now, [act, file]) => perform(now, act, file).desk, desk);

/** How the drawing starts: a volume in use, where one file already lies in two parts. */
export const START: Desk = performAll(EMPTY, [["store", 0], ["store", 1], ["free", 0], ["store", 2]]);

/**
 * What happens next when nobody is there: never the same paper twice in a row,
 * and rather something with the volume. The first thing anybody sees is a file
 * going onto the volume in pieces.
 */
export function idleNext(desk: Desk, last: number | null, random: () => number = Math.random): readonly [Act, number] {
  if (last === null) return ["store", 0];
  const next = PAPERS.flatMap((_, file): Array<readonly [Act, number]> => {
    if (file === last) return [];
    const volume: Act = entryOf(desk, file) ? "free" : "store";
    // The volume is never left empty.
    if (volume === "free" && desk.root.length === 1) return [["move", file]];
    return [["move", file], [volume, file], [volume, file]];
  });
  return next[Math.min(next.length - 1, Math.floor(random() * next.length))] ?? ["move", 0];
}
