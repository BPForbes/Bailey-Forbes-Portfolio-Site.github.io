const CHUNK = 384;
const PEOPLE = ["Oksana", "Thandiwe", "Matteo"];
const ME = 0;
const EVERYONE = -1;
const FLAGS = "-vw";
const nameOf = (member) => PEOPLE[member] ?? "";
function pieces(bytes) {
  return Array.from({ length: Math.ceil(bytes / CHUNK) }, (_, i) => Math.min(CHUNK, bytes - i * CHUNK));
}
function receivers(from, to) {
  if (to !== EVERYONE) return to === from ? [] : [to];
  return PEOPLE.map((_, i) => i).filter((i) => i !== from);
}
function command({ kind, to, what }) {
  if (kind === "message") return `server msg ${to === EVERYONE ? "" : `-user ${nameOf(to)} `}${what}`;
  return `server file ${to === EVERYONE ? "-all" : `-user ${nameOf(to)}`} ./${what} ${FLAGS}`;
}
function arrival({ kind, from, to, what }) {
  const who = to === EVERYONE ? `From ${nameOf(from)}` : `${nameOf(from)} -> You`;
  return `[Server ${kind === "message" ? "Message" : "File"}, ${who}]: ${what}`;
}
const mayKeep = (flags) => flags.startsWith("-") && flags.includes("w");
const shareId = (serial) => `share-1792500775-${serial}`;
const answerCommand = (accept, share) => accept ? `server file accept ${share} --server-share` : `server file decline ${share}`;
const answered = (accept, share, file) => accept ? `[Server] saved to server_shared/${file}` : `[Server] declined ${share}`;
function wrap(text, columns) {
  const rows = [];
  let row = "";
  const parts = text.split(" ").flatMap((word, i) => {
    const bits = word.length > columns ? (word.match(/[^-/]*[-/]?/g) ?? []).filter(Boolean) : [word];
    return bits.map((bit, k) => i > 0 && k === 0 ? ` ${bit}` : bit);
  });
  for (const part of parts) {
    if (row !== "" && row.length + part.length > columns) {
      rows.push(row);
      row = part.trimStart();
    } else row += part;
    while (row.length > columns) {
      rows.push(row.slice(0, columns));
      row = row.slice(columns);
    }
  }
  rows.push(row);
  return rows;
}
function fitting(lines, rows) {
  let shown = (lines[lines.length - 1] ?? []).slice(-rows);
  for (let i = lines.length - 2; i >= 0; i--) {
    const line = lines[i] ?? [];
    if (line.length + shown.length > rows) break;
    shown = [...line, ...shown];
  }
  return shown;
}
function shares(bytes) {
  let from = 0;
  return pieces(bytes).map((size) => ({ from: from / bytes, to: (from += size) / bytes }));
}
const BOXES = [
  [ME, [64, 438, 512, 180]],
  [1, [8, 12, 232, 234]],
  [2, [400, 12, 232, 234]],
  [EVERYONE, [196, 288, 248, 98]]
];
function targetAt(x, y) {
  const found = BOXES.find(([, [left, top, width, height]]) => x >= left && x <= left + width && y >= top && y <= top + height);
  return found && found[0] !== ME ? found[0] : null;
}
const both = (members) => members.map(nameOf).join(" and ");
const hint = (kind) => `You are at ${nameOf(ME)}\u2019s computer. Press another computer to send it the ${kind}, or press the host to reach everyone.`;
const busy = (members, file, waits) => !waits ? `${file} is still on its way or being answered. Try again in a moment.` : `${both(members)} ${members.length === 1 ? "has" : "have"} not answered yet. Accept or decline ${file} first.`;
function report(parcel) {
  const typed = `You typed \u201C${command(parcel)}\u201D.`;
  const to = receivers(parcel.from, parcel.to);
  const all = parcel.to === EVERYONE;
  if (parcel.kind === "message") {
    return all ? `${typed} The host passed it to ${both(to)}. The sender gets no copy.` : `${typed} It went through the host to ${both(to)}. Nobody else got it.`;
  }
  const count = pieces(parcel.bytes).length;
  return `${typed} The file went through the host in ${count} pieces. ${both(to)} can accept or decline it.`;
}
const answerReport = (accept, who, share) => `${nameOf(who)} typed \u201C${answerCommand(accept, share)}\u201D. ${accept ? "The file is saved in server_shared." : "The file is not kept."}`;
export {
  BOXES,
  CHUNK,
  EVERYONE,
  FLAGS,
  ME,
  PEOPLE,
  answerCommand,
  answerReport,
  answered,
  arrival,
  busy,
  command,
  fitting,
  hint,
  mayKeep,
  pieces,
  receivers,
  report,
  shareId,
  shares,
  targetAt,
  wrap
};
