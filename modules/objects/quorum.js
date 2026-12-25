const NEEDED = 2;
const LINGER = 4;
const DEPARTMENTS = [
  { name: "Engineering", people: ["Oksana", "Matteo", "Yuki"] },
  { name: "Finance", people: ["Linnea", "Kwame", "Rashid"] },
  { name: "Security", people: ["Thandiwe", "Anselm", "Ilse"] }
];
const SIZE = 3;
const departmentOf = (key) => Math.floor(key / SIZE);
const opens = (parts) => parts.filter(Boolean).length >= NEEDED;
const keysOf = (department, keysIn) => keysIn.slice(department * SIZE, (department + 1) * SIZE);
const openDepartments = (keysIn) => DEPARTMENTS.map((_, department) => opens(keysOf(department, keysIn)));
function createRing(keys) {
  const pointed = new Array(keys).fill(false);
  const kept = new Array(keys).fill(false);
  const guests = new Array(keys).fill(null);
  const claim = (key) => {
    guests[key] = null;
    const guest = guests.indexOf(key);
    if (guest >= 0) guests[guest] = null;
  };
  let left = Infinity;
  return {
    get in() {
      return pointed.map((yes, key) => yes || kept[key] === true);
    },
    get guests() {
      return [...guests];
    },
    put(key, department, near) {
      if (departmentOf(key) === department) {
        claim(key);
        kept[key] = true;
        return "right";
      }
      this.take(key);
      const there = this.in;
      const free = [0, 1, 2].map((person) => department * SIZE + person).filter((port) => !there[port] && !guests.includes(port)).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
      if (free === void 0) return "full";
      guests[key] = free;
      return "wrong";
    },
    take(key) {
      kept[key] = false;
      pointed[key] = false;
      guests[key] = null;
    },
    point(key) {
      claim(key);
      pointed[key] = true;
      left = Infinity;
    },
    leave() {
      left = LINGER;
    },
    press(key) {
      claim(key);
      if (kept[key]) {
        kept[key] = false;
        pointed[key] = false;
      } else kept[key] = true;
    },
    pass(seconds) {
      if (left === Infinity) return false;
      left -= seconds;
      if (left > 0) return false;
      left = Infinity;
      const any = pointed.some((yes, key) => yes && !kept[key]);
      pointed.fill(false);
      return any;
    }
  };
}
const list = (words) => words.length < 2 ? words[0] ?? "" : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
const RULE = "Two people open their department. Two departments open the master lock.";
const refusal = (key, department) => {
  const home = DEPARTMENTS[departmentOf(key)];
  return `${home?.people[key % SIZE]}\u2019s key belongs to ${home?.name}. It doesn\u2019t count in ${DEPARTMENTS[department]?.name}.`;
};
function standing(keysIn) {
  if (!keysIn.some(Boolean)) return RULE;
  const open = openDepartments(keysIn);
  const names = DEPARTMENTS.filter((_, i) => open[i]).map((department) => department.name);
  if (names.length >= NEEDED) return `${list(names)} are open, so the master lock opens.`;
  if (names.length === 1) return `${names[0]} is open. One more department opens the master lock.`;
  const waiting = DEPARTMENTS.flatMap((department, i) => {
    const who = department.people.filter((_, person) => keysOf(i, keysIn)[person]);
    return who.length > 0 ? [`${department.name} has ${list(who)}`] : [];
  });
  return `${list(waiting)}. ${waiting.length > 1 ? "Each department" : "It"} needs two people.`;
}
export {
  DEPARTMENTS,
  LINGER,
  NEEDED,
  RULE,
  createRing,
  departmentOf,
  keysOf,
  openDepartments,
  opens,
  refusal,
  standing
};
