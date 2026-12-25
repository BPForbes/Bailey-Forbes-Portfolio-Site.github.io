const NEEDED = 2;
const LINGER = 3;
const opens = (keysIn) => keysIn.filter(Boolean).length >= NEEDED;
function createRing(keys) {
  const pointed = new Array(keys).fill(false);
  const kept = new Array(keys).fill(false);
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
    }
  };
}
function standing(names, keysIn) {
  const there = names.filter((_, key) => keysIn[key]);
  if (there.length === 0) return "Three USB keys, one lock. Plug in any two to open it.";
  if (there.length === 1) return `${there[0]} is in. One is never enough.`;
  if (there.length === 2) return `${there[0]} and ${there[1]} are in. Two of three open the lock.`;
  return "All three are in. Two would have been enough.";
}
export {
  LINGER,
  NEEDED,
  createRing,
  opens,
  standing
};
