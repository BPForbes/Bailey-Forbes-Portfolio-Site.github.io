/**
 * Which USB keys are in, and what that opens. The rule KeyQuorum's own demo
 * uses, any two of three, at two levels: two people open their department, and
 * two departments open the master lock. No drawing here, so it can be tested as
 * it is.
 *
 * Pointing at a key plugs it in, and it stays in while the pointer goes on to
 * the next. Once the pointer has left them all, those come out again after a
 * while. Pressing a key keeps it in until it is pressed again.
 *
 * A key can also be put in a port of another department. It is a guest there: it
 * never counts, and it does not disturb the keys that do.
 */
export const NEEDED = 2;
/** How long a key stays in after the pointer has left, in seconds. */
export const LINGER = 4;

export interface Department {
  readonly name: string;
  readonly people: readonly string[];
}

/** The departments of the page's own example, and who works in them. */
export const DEPARTMENTS: readonly Department[] = [
  { name: "Engineering", people: ["Oksana", "Matteo", "Yuki"] },
  { name: "Finance", people: ["Linnea", "Kwame", "Rashid"] },
  { name: "Security", people: ["Thandiwe", "Anselm", "Ilse"] },
];
const SIZE = 3;

/** The department a key, or a port, belongs to. */
export const departmentOf = (key: number): number => Math.floor(key / SIZE);

export const opens = (parts: readonly boolean[]): boolean => parts.filter(Boolean).length >= NEEDED;

/** The keys of one department, out of a list of everybody's. */
export const keysOf = (department: number, keysIn: readonly boolean[]): boolean[] =>
  keysIn.slice(department * SIZE, (department + 1) * SIZE);

/** Which departments are open. */
export const openDepartments = (keysIn: readonly boolean[]): boolean[] =>
  DEPARTMENTS.map((_, department) => opens(keysOf(department, keysIn)));

export interface Ring {
  /** Which keys a visitor has put in, by pointing or by pressing. */
  readonly in: readonly boolean[];
  point(key: number): void;
  leave(): void;
  press(key: number): void;
  /** The port of another department each key is in, if any. */
  readonly guests: readonly (number | null)[];
  /**
   * Put a key in a department, as near to a port as can be. In its own it stays
   * in and counts. In another it is a guest, if there is a free port.
   */
  put(key: number, department: number, near: number): "right" | "wrong" | "full";
  /** Take a key out, wherever it is. */
  take(key: number): void;
  /** Time goes by. Returns true when keys have just come out by themselves. */
  pass(seconds: number): boolean;
}

export function createRing(keys: number): Ring {
  const pointed = new Array<boolean>(keys).fill(false);
  const kept = new Array<boolean>(keys).fill(false);
  const guests = new Array<number | null>(keys).fill(null);
  /** The owner of a port comes first, and a key is only ever in one place. */
  const claim = (key: number): void => {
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
      const free = [0, 1, 2]
        .map((person) => department * SIZE + person)
        .filter((port) => !there[port] && !guests.includes(port))
        .sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
      if (free === undefined) return "full";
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
    },
  };
}

const list = (words: readonly string[]): string =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

export const RULE = "Two people open their department. Two departments open the master lock.";

/** Why a key does nothing in another department. */
export const refusal = (key: number, department: number): string => {
  const home = DEPARTMENTS[departmentOf(key)];
  return `${home?.people[key % SIZE]}’s key belongs to ${home?.name}. It doesn’t count in ${DEPARTMENTS[department]?.name}.`;
};

/** Where things stand, in a sentence or two. */
export function standing(keysIn: readonly boolean[]): string {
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
