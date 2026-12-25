const CLUSTER = 512;
const CLUSTERS = 32;
const FOLDER = "team";
const DESK = "/desk";
const PAPERS = [
  { name: "plan.txt", bytes: 1900, lines: ["Plan for the week", "Mon  Oksana, disk", "Tue  Rashid, shell", "Wed  Ilse, tests"] },
  { name: "todo.txt", bytes: 300, lines: ["To do", "Call Linnea", "Book the lab", "Thank Anselm"] },
  { name: "timesheet.txt", bytes: 3100, lines: ["Hours this week", "Yuki       6", "Kwame      7", "Thandiwe   8"] }
];
const VERBS = ["dir", "cat", "mv", "mkdir", "rmdir", "diskput", "diskget", "diskdel"];
const EMPTY = {
  folder: true,
  inside: PAPERS.map(() => false),
  table: new Array(CLUSTERS).fill("free"),
  root: []
};
const paper = (file) => PAPERS[file] ?? { name: "", bytes: 0, lines: [] };
const clustersFor = (bytes) => Math.ceil(bytes / CLUSTER);
const count = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const pathOf = (desk, file) => (desk.inside[file] ? `${FOLDER}/` : "") + paper(file).name;
const entryOf = (desk, file) => desk.root.find((entry) => entry.file === file);
function chainOf(desk, file) {
  const chain = [];
  let at = entryOf(desk, file)?.first;
  while (typeof at === "number" && chain.length < CLUSTERS) {
    chain.push(at);
    at = desk.table[at];
  }
  return chain;
}
function volumeName(name, taken) {
  const [base = "", ending = ""] = name.toUpperCase().split(".");
  if (base.length <= 8 && ending.length <= 3) return `${base}.${ending}`;
  for (let n = 1; n <= 9; n++) {
    const short = `${base.slice(0, 6)}~${n}.${ending.slice(0, 3)}`;
    if (!taken.includes(short)) return short;
  }
  throw new Error(`No name left for ${name}`);
}
function lineFor(desk, verb, file) {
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
const named = (path) => PAPERS.findIndex((one) => one.name === path?.replace(`${FOLDER}/`, ""));
function run(desk, line) {
  const [verb, first = "", second = ""] = line.split(" ");
  const reply = (ok, file, out, note, next = {}) => ({
    verb,
    file,
    ok,
    out,
    note,
    desk: { ...desk, ...next }
  });
  const freed = (table, chain) => {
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
      const what = [count(names.length, "file"), ...folders.length > 0 ? ["1 folder"] : []].join(" and ");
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
        { inside: desk.inside.map((was, i) => i === file ? into : was) }
      );
    }
    case "diskput": {
      const file = named(first);
      const old = entryOf(desk, file);
      const name = old?.name === second ? second : volumeName(second, desk.root.map((entry) => entry.name));
      const need = clustersFor(paper(file).bytes);
      const free = desk.table.flatMap((link, at) => link === "free" ? [at] : []).slice(0, need);
      const [start] = free;
      if (start === void 0 || free.length < need)
        return reply(false, file, ["diskput: failed (out of space, root directory full, or invalid name)."], "The volume has too few free clusters for this file.");
      const table = freed([...desk.table], chainOf(desk, file));
      free.forEach((at, i) => table[at] = free[i + 1] ?? "end");
      const size = `${count(paper(file).bytes, "byte")}`;
      return reply(
        true,
        file,
        [`diskput: stored ${DESK}/${first} on volume.`],
        `${size}, ${CLUSTER} to a cluster: ${need === 1 ? "even a small file takes 1 whole cluster" : `it takes ${count(need, "cluster")}`}. The volume calls it ${name}.`,
        { table, root: [...desk.root.filter((entry) => entry !== old), { name, file, first: start }] }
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
        `diskget reads ${pieces === 1 ? "the cluster" : `the ${pieces} clusters in order`} and writes the file back. The copy on the volume stays.`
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
        { table: freed([...desk.table], chain), root: desk.root.filter((one) => one !== entry) }
      );
    }
  }
}
const runAll = (desk, lines) => lines.reduce((now, line) => run(now, line).desk, desk);
const START = runAll(EMPTY, [
  "diskput plan.txt plan.txt",
  "diskput todo.txt todo.txt",
  "diskdel PLAN.TXT",
  "diskput timesheet.txt timesheet.txt"
]);
function idleLine(desk, last, random = Math.random) {
  if (last === null) return lineFor(desk, "diskput", 0);
  const lines = [];
  const offer = (verb, file, times) => {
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
export {
  CLUSTER,
  CLUSTERS,
  DESK,
  EMPTY,
  FOLDER,
  PAPERS,
  START,
  VERBS,
  chainOf,
  clustersFor,
  entryOf,
  idleLine,
  lineFor,
  pathOf,
  run,
  runAll,
  volumeName
};
