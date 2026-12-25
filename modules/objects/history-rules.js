const PEOPLE = ["Oksana", "Rashid"];
const OWNER = "Linnea";
const SIDES = ["left", "right"];
const WORDINGS = [
  ["Open: 07:30", "Open: 08:00", "Open: 07:00", "Open: 08:30", "Open: 06:30"],
  ["Lead: Yuki", "Lead: Thandiwe", "Lead: Matteo", "Lead: Ilse", "Lead: Kwame"],
  ["Room: 204", "Room: 118", "Room: 310", "Room: 205", "Room: 112"],
  ["Backup: Monday", "Backup: Friday", "Backup: Tuesday", "Backup: Sunday", "Backup: Thursday"],
  ["Close: 18:00", "Close: 17:30", "Close: 19:00", "Close: 17:00", "Close: 18:30"]
];
const LINES = WORDINGS.length;
const KEPT = 12;
const BEHIND = 2;
function changes(base, other) {
  const found = [];
  for (let at = 0; at < base.length; at++) {
    if (base[at] === other[at]) continue;
    const start = at;
    while (at < base.length && base[at] !== other[at]) at++;
    found.push({ start, end: at, lines: other.slice(start, at) });
  }
  return found;
}
function mergeText(base, left, right) {
  const [ours, theirs] = [changes(base, left), changes(base, right)];
  const both = /* @__PURE__ */ new Set();
  for (const one of ours) {
    for (const other of theirs) {
      if (one.start === other.start && one.end === other.end && one.lines.join("\n") === other.lines.join("\n")) continue;
      for (let line = Math.max(one.start, other.start); line < Math.min(one.end, other.end); line++) both.add(line);
    }
  }
  if (both.size > 0) return { kind: "conflict", lines: Array.from(both).sort((a, b) => a - b) };
  const text = [...base];
  for (const change of [...ours, ...theirs]) text.splice(change.start, change.lines.length, ...change.lines);
  return { kind: "clean", text };
}
function createHistory() {
  let revisions = [];
  let base;
  let tips;
  let stopped = [];
  let ahead = [0, 0];
  let count = 0;
  const add = (by, parents, text, signed) => {
    const made = {
      n: ++count,
      by,
      column: Math.max(0, ...parents.map((parent) => parent.column + 1), ...revisions.map((one) => one.column - BEHIND)),
      parents: parents.map((parent) => parent.n),
      text,
      signed,
      // The owner's signature is enough. Anybody else's waits for a countersignature.
      trusted: signed && by === 2
    };
    revisions.push(made);
    return made;
  };
  const lastTrusted = () => [...revisions].reverse().find((one) => one.trusted) ?? base;
  const start = () => {
    count = 0;
    revisions = [];
    stopped = [];
    base = add(2, [], WORDINGS.map((line) => line[0] ?? ""), true);
    tips = [base, base];
    ahead = [0, 0];
  };
  const forked = () => tips[0] !== base && tips[1] !== base;
  const join = (text, signed) => {
    const made = add(2, tips, text, signed);
    base = made;
    tips = [made, made];
    ahead = [0, 0];
    stopped = [];
    const safe = lastTrusted();
    revisions = revisions.filter((one) => one === safe || made.parents.includes(one.n) || one.column > made.column - KEPT);
    return made;
  };
  const latestUnsigned = () => [...revisions].reverse().find((one) => !one.signed);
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
      return forked() && !was ? `${did} The history now has two heads, and both are kept. (keyquorum file checkin, then file import)` : `${did} (keyquorum file checkin)`;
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
        return `${OWNER} countersigned R${waiting.n}, ${PEOPLE[waiting.by]}\u2019s change. Now it is trusted, and it can be shared. (keyquorum file countersign)`;
      }
      made.signed = true;
      made.trusted = true;
      return `${OWNER} signed R${made.n}. Now it is trusted, and it can be shared. (keyquorum file sign)`;
    },
    keep(side) {
      if (stopped.length === 0) return "Nothing to resolve. You only choose a side when a merge has stopped.";
      const made = join(tips[side].text, true);
      return `${OWNER} kept the ${SIDES[side]} side, ${PEOPLE[side]}\u2019s. The choice is signed as hers, so R${made.n} is trusted. (keyquorum file resolve --keep ${SIDES[side]})`;
    },
    reset() {
      start();
      return `A new file with one revision, R1, signed by ${OWNER}. Press a line on either sheet to change it. (keyquorum file track)`;
    }
  };
}
export {
  LINES,
  OWNER,
  PEOPLE,
  WORDINGS,
  changes,
  createHistory,
  mergeText
};
