/**
 * How a tracked file's history grows in KeyQuorum: check-ins, forks, merges and
 * signatures. No drawing here, so it can be tested as it is.
 *
 * The merge is the project's own (merge_text in src/file_history/merge.rs):
 * three texts, line by line, against the revision both sides started from.
 * Changes to different lines combine, and lines next to each other are
 * different lines. Changes to the same line stop, and a person decides.
 *
 * The people follow the project's standard rules (policy.rs, resolve.rs).
 * Linnea owns the file and wrote its first revision, so her signature alone
 * makes a revision trusted, and she is the reviewer the first rule picks.
 * Oksana and Rashid sign what they check in, but that alone is not enough:
 * Linnea, who is over them, has to countersign it.
 *
 * R1, R2 and so on are the drawing's short names. A real label is longer: the
 * file's name, the time and the author (generated_label in revision.rs).
 */
export type Side = 0 | 1;
export const PEOPLE = ["Oksana", "Rashid"] as const;
export const OWNER = "Linnea";
const SIDES = ["left", "right"] as const;

/** Every wording a line can have. Oksana takes the next one, Rashid the one after that. */
export const WORDINGS: readonly (readonly string[])[] = [
  ["Open: 07:30", "Open: 08:00", "Open: 07:00", "Open: 08:30", "Open: 06:30"],
  ["Lead: Yuki", "Lead: Thandiwe", "Lead: Matteo", "Lead: Ilse", "Lead: Kwame"],
  ["Room: 204", "Room: 118", "Room: 310", "Room: 205", "Room: 112"],
  ["Backup: Monday", "Backup: Friday", "Backup: Tuesday", "Backup: Sunday", "Backup: Thursday"],
  ["Close: 18:00", "Close: 17:30", "Close: 19:00", "Close: 17:00", "Close: 18:30"],
];
export const LINES = WORDINGS.length;
/** Revisions this many columns behind the newest are forgotten. */
const KEPT = 12;
/** A person who was left behind goes on at most this many columns behind the newest, not out of sight. */
const BEHIND = 2;

/** One side's change: the lines from `start` up to `end` become `lines`. */
interface Change {
  readonly start: number;
  readonly end: number;
  readonly lines: readonly string[];
}

/** Lines are only ever reworded here, so a change is a run of lines that differ. */
export function changes(base: readonly string[], other: readonly string[]): Change[] {
  const found: Change[] = [];
  for (let at = 0; at < base.length; at++) {
    if (base[at] === other[at]) continue;
    const start = at;
    while (at < base.length && base[at] !== other[at]) at++;
    found.push({ start, end: at, lines: other.slice(start, at) });
  }
  return found;
}

export type Merged =
  | { readonly kind: "clean"; readonly text: readonly string[] }
  /** The lines both sides touched, counted from 0. */
  | { readonly kind: "conflict"; readonly lines: readonly number[] };

export function mergeText(base: readonly string[], left: readonly string[], right: readonly string[]): Merged {
  const [ours, theirs] = [changes(base, left), changes(base, right)];
  const both = new Set<number>();
  for (const one of ours) {
    for (const other of theirs) {
      // Both sides made exactly this change.
      if (one.start === other.start && one.end === other.end && one.lines.join("\n") === other.lines.join("\n")) continue;
      for (let line = Math.max(one.start, other.start); line < Math.min(one.end, other.end); line++) both.add(line);
    }
  }
  if (both.size > 0) return { kind: "conflict", lines: Array.from(both).sort((a, b) => a - b) };
  const text = [...base];
  for (const change of [...ours, ...theirs]) text.splice(change.start, change.lines.length, ...change.lines);
  return { kind: "clean", text };
}

export interface Revision {
  /** Its number, in the order of the check-ins. */
  readonly n: number;
  /** Whose it is: one of the two people, or 2 for the file's owner. */
  readonly by: Side | 2;
  /** How far along the history it is. */
  readonly column: number;
  readonly parents: readonly number[];
  readonly text: readonly string[];
  signed: boolean;
  trusted: boolean;
}

export interface FileHistory {
  readonly revisions: readonly Revision[];
  /** What is on each person's sheet. */
  sheet(side: Side): readonly string[];
  /** Whether a line differs from the revision both sides started from. */
  changed(side: Side, line: number): boolean;
  /** How many revisions a person has checked in since then. */
  ahead(side: Side): number;
  readonly forked: boolean;
  /** The revision both sides share, and each side's newest: what the next merge works from. */
  readonly open: readonly Revision[];
  /** The lines a merge stopped at, or nothing. */
  readonly stopped: readonly number[];
  /** The newest merge that nobody has signed. */
  readonly unsigned: Revision | undefined;
  /** What sharing would send: the newest trusted revision. */
  readonly shareable: Revision;
  // Each of these does what its command does, or nothing, and says which.
  edit(side: Side, line: number): string;
  merge(): string;
  sign(): string;
  keep(side: Side): string;
  reset(): string;
}

export function createHistory(): FileHistory {
  let revisions: Revision[] = [];
  /** The revision both sides started from, and where each of them is now. */
  let base: Revision;
  let tips: [Revision, Revision];
  let stopped: readonly number[] = [];
  /** Check-ins on each side since `base`. */
  let ahead: [number, number] = [0, 0];
  let count = 0;

  const add = (by: Side | 2, parents: readonly Revision[], text: readonly string[], signed: boolean): Revision => {
    const made: Revision = {
      n: ++count,
      by,
      column: Math.max(0, ...parents.map((parent) => parent.column + 1), ...revisions.map((one) => one.column - BEHIND)),
      parents: parents.map((parent) => parent.n),
      text,
      signed,
      // The owner's signature is enough. Anybody else's waits for a countersignature.
      trusted: signed && by === 2,
    };
    revisions.push(made);
    return made;
  };
  const lastTrusted = (): Revision => [...revisions].reverse().find((one) => one.trusted) ?? base;
  const start = (): void => {
    count = 0;
    revisions = [];
    stopped = [];
    base = add(2, [], WORDINGS.map((line) => line[0] ?? ""), true);
    tips = [base, base];
    ahead = [0, 0];
  };
  const forked = (): boolean => tips[0] !== base && tips[1] !== base;
  const join = (text: readonly string[], signed: boolean): Revision => {
    const made = add(2, tips, text, signed);
    base = made;
    tips = [made, made];
    ahead = [0, 0];
    stopped = [];
    const safe = lastTrusted();
    revisions = revisions.filter((one) => one === safe || made.parents.includes(one.n) || one.column > made.column - KEPT);
    return made;
  };
  const latestUnsigned = (): Revision | undefined => [...revisions].reverse().find((one) => !one.signed);
  start();

  return {
    get revisions() {
      return revisions;
    },
    sheet: (side) => tips[side].text,
    changed: (side, line) => tips[side].text[line] !== base.text[line],
    ahead: (side) => ahead[side],
    get open() {
      return [base, ...tips];
    },
    get forked() {
      return forked();
    },
    get stopped() {
      return stopped;
    },
    get unsigned() {
      return latestUnsigned();
    },
    get shareable() {
      return lastTrusted();
    },
    edit(side, line) {
      const wordings = WORDINGS[line];
      if (!wordings) return "";
      const was = forked();
      const text = [...tips[side].text];
      text[line] = wordings[(wordings.indexOf(text[line] ?? "") + side + 1) % wordings.length] ?? "";
      const made = add(side, [tips[side]], text, true);
      tips[side] = made;
      ahead[side]++;
      stopped = [];
      const did = `${PEOPLE[side]} changed line ${line + 1} and checked in R${made.n}.`;
      return forked() && !was
        ? `${did} The history now has two heads, and both are kept. (keyquorum file checkin, then file import)`
        : `${did} (keyquorum file checkin)`;
    },
    merge() {
      if (!forked()) return "Nothing to merge. A merge joins exactly two heads, so change a line on both sheets first.";
      const [left, right] = tips;
      const result = mergeText(base.text, left.text, right.text);
      if (result.kind === "conflict") {
        stopped = result.lines;
        const lines = stopped.map((line) => line + 1);
        const named = lines.length > 1 ? `lines ${lines.slice(0, -1).join(", ")} and ${lines[lines.length - 1]}` : `line ${lines[0]}`;
        return `Both changed ${named}, so the merge stopped. ${OWNER} decides: keep the left side or the right side. (keyquorum file merge)`;
      }
      const made = join(result.text, false);
      return `R${left.n} and R${right.n} combined into R${made.n} by themselves. It is not trusted until ${OWNER} signs it. (keyquorum file merge)`;
    },
    sign() {
      const made = latestUnsigned();
      if (!made) {
        if (stopped.length > 0) return "There is no merge to sign yet. Keep the left or the right side first.";
        if (forked()) return "The history has two heads. Press Merge first, then sign the result.";
        const waiting = tips.find((tip) => !tip.trusted);
        if (!waiting) return "Nothing waits for a signature. The newest revision is already trusted.";
        waiting.trusted = true;
        return `${OWNER} countersigned R${waiting.n}, ${PEOPLE[waiting.by as Side]}’s change. Now it is trusted, and it can be shared. (keyquorum file countersign)`;
      }
      made.signed = true;
      made.trusted = true;
      return `${OWNER} signed R${made.n}. Now it is trusted, and it can be shared. (keyquorum file sign)`;
    },
    keep(side) {
      if (stopped.length === 0) return "Nothing to resolve. You only choose a side when a merge has stopped.";
      const made = join(tips[side].text, true);
      return `${OWNER} kept the ${SIDES[side]} side, ${PEOPLE[side]}’s. The choice is signed as hers, so R${made.n} is trusted. (keyquorum file resolve --keep ${SIDES[side]})`;
    },
    reset() {
      start();
      return `A new file with one revision, R1, signed by ${OWNER}. Press a line on either sheet to change it. (keyquorum file track)`;
    },
  };
}
