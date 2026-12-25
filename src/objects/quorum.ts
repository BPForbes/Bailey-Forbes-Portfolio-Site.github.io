/**
 * Which USB keys are in, and whether that is enough. The rule KeyQuorum's own
 * demo uses: any two of three. No drawing here, so it can be tested as it is.
 *
 * Pointing at a key plugs it in, and it stays in while the pointer goes on to
 * the next. Once the pointer has left them all, those come out again after a
 * while. Pressing a key keeps it in until it is pressed again.
 */
export const NEEDED = 2;
/** How long a key stays in after the pointer has left, in seconds. */
export const LINGER = 3;

export const opens = (keysIn: readonly boolean[]): boolean => keysIn.filter(Boolean).length >= NEEDED;

export interface Ring {
  /** Which keys a visitor has put in, by pointing or by pressing. */
  readonly in: readonly boolean[];
  point(key: number): void;
  leave(): void;
  press(key: number): void;
  /** Time goes by. Returns true when keys have just come out by themselves. */
  pass(seconds: number): boolean;
}

export function createRing(keys: number): Ring {
  const pointed = new Array<boolean>(keys).fill(false);
  const kept = new Array<boolean>(keys).fill(false);
  let left = Infinity;
  return {
    get in() {
      return pointed.map((yes, key) => yes || kept[key] === true);
    },
    point(key) {
      pointed[key] = true;
      left = Infinity;
    },
    leave() {
      left = LINGER;
    },
    press(key) {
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

/** Where things stand, in a sentence. */
export function standing(names: readonly string[], keysIn: readonly boolean[]): string {
  const there = names.filter((_, key) => keysIn[key]);
  if (there.length === 0) return "Three USB keys, one lock. Plug in any two to open it.";
  if (there.length === 1) return `${there[0]} is in. One is never enough.`;
  if (there.length === 2) return `${there[0]} and ${there[1]} are in. Two of three open the lock.`;
  return "All three are in. Two would have been enough.";
}
