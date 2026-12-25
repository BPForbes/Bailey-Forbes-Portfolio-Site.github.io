const CLUSTER = 512;
const CLUSTERS = 32;
const FOLDERS = ["desk", "team"];
const PAPERS = [
  { name: "plan.txt", bytes: 1900 },
  { name: "todo.txt", bytes: 300 },
  { name: "schedule.txt", bytes: 3100 }
];
const ACTS = ["move", "store", "free"];
const EMPTY = {
  inside: PAPERS.map(() => false),
  table: new Array(CLUSTERS).fill("free"),
  root: []
};
const paper = (file) => PAPERS[file] ?? { name: "", bytes: 0 };
const clustersFor = (bytes) => Math.ceil(bytes / CLUSTER);
const count = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const folderOf = (desk, file) => FOLDERS[desk.inside[file] ? 1 : 0];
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
function placeFor(desk, file) {
  const need = clustersFor(paper(file).bytes);
  const free = desk.table.flatMap((link, at) => link === "free" ? [at] : []);
  return free.length < need ? [] : free.slice(0, need);
}
function perform(desk, act, file) {
  const { name, bytes } = paper(file);
  const entry = entryOf(desk, file);
  const chain = chainOf(desk, file);
  const reply = (ok, note, next = {}) => ({ act, file, ok, note, desk: { ...desk, ...next } });
  const freed = () => desk.table.map((link, at) => chain.includes(at) ? "free" : link);
  switch (act) {
    case "move": {
      const inside = desk.inside.map((was, other) => other === file ? !was : was);
      const stays = entry ? " Its copy on the volume does not change." : "";
      return reply(true, `${name} is now in the ${FOLDERS[inside[file] ? 1 : 0]} folder.${stays}`, { inside });
    }
    case "store": {
      const place = placeFor(desk, file);
      const [first] = place;
      if (first === void 0) return reply(false, `The volume has too few free blocks for ${name}.`);
      const table = freed();
      place.forEach((at, i) => table[at] = place[i + 1] ?? "end");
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
        root: desk.root.filter((one) => one !== entry)
      });
    }
  }
}
function describe(desk, what) {
  if (what === "volume") {
    const used = desk.table.filter((link) => link !== "free").length;
    return `The volume holds ${count(desk.root.length, "file")}. ${used} of its ${CLUSTERS} blocks are in use.`;
  }
  const names = PAPERS.filter((_, file) => folderOf(desk, file) === what).map((one) => one.name);
  if (names.length === 0) return `The ${what} folder is empty.`;
  return `The ${what} folder holds ${count(names.length, "paper")}: ${names.join(", ")}.`;
}
const performAll = (desk, acts) => acts.reduce((now, [act, file]) => perform(now, act, file).desk, desk);
const START = performAll(EMPTY, [["store", 0], ["store", 1], ["free", 0], ["store", 2]]);
function idleNext(desk, last, random = Math.random) {
  if (last === null) return ["store", 0];
  const next = PAPERS.flatMap((_, file) => {
    if (file === last) return [];
    const volume = entryOf(desk, file) ? "free" : "store";
    if (volume === "free" && desk.root.length === 1) return [["move", file]];
    return [["move", file], [volume, file], [volume, file]];
  });
  return next[Math.min(next.length - 1, Math.floor(random() * next.length))] ?? ["move", 0];
}
export {
  ACTS,
  CLUSTER,
  CLUSTERS,
  EMPTY,
  FOLDERS,
  PAPERS,
  START,
  chainOf,
  clustersFor,
  count,
  describe,
  entryOf,
  folderOf,
  idleNext,
  perform,
  performAll,
  placeFor
};
