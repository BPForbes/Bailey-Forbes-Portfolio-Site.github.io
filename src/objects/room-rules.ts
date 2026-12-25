/**
 * What a Flinstone session does with a message or a file: who gets it, what is
 * typed to send it, and what each shell prints. No drawing here, so it can be
 * tested as it is.
 *
 * Every command and every line in brackets is the project's own: the commands
 * from the shell's help (userland/shell/common.c), the lines from fl_colors.c,
 * cmd_server_file.c and net_file_delivery.c. Only the people, the texts and the
 * file names are made up.
 */

/** The most a FILE_CHUNK carries (FL_SERVER_FILE_CHUNK_MAX), in bytes. */
export const CHUNK = 384;

/** The three members. The host is the computer they have all joined. */
export const PEOPLE = ["Oksana", "Thandiwe", "Matteo"] as const;
/** The visitor sits at the first one. */
export const ME = 0;
export const EVERYONE = -1;

export type Kind = "message" | "file";

export interface Parcel {
  readonly kind: Kind;
  /** A member, and a member or EVERYONE. */
  readonly from: number;
  readonly to: number;
  /** The words of the message, or the file's name. */
  readonly what: string;
  /** The size of the file, in bytes. */
  readonly bytes: number;
}

/** Everybody can view and write it. Without "w" a file cannot be kept (see mayKeep). */
export const FLAGS = "-vw";

const nameOf = (member: number): string => PEOPLE[member] ?? "";

/** How many bytes each piece of a file carries: 384, and what is left in the last. */
export function pieces(bytes: number): number[] {
  return Array.from({ length: Math.ceil(bytes / CHUNK) }, (_, i) => Math.min(CHUNK, bytes - i * CHUNK));
}

/** Which members get it: one, or all of them but the sender. */
export function receivers(from: number, to: number): number[] {
  if (to !== EVERYONE) return to === from ? [] : [to];
  return PEOPLE.map((_, i) => i).filter((i) => i !== from);
}

/** What the sender types. */
export function command({ kind, to, what }: Parcel): string {
  if (kind === "message") return `server msg ${to === EVERYONE ? "" : `-user ${nameOf(to)} `}${what}`;
  return `server file ${to === EVERYONE ? "-all" : `-user ${nameOf(to)}`} ./${what} ${FLAGS}`;
}

/** What a receiver's shell prints. A sender's own shell prints no copy. */
export function arrival({ kind, from, to, what }: Parcel): string {
  const who = to === EVERYONE ? `From ${nameOf(from)}` : `${nameOf(from)} -> You`;
  return `[Server ${kind === "message" ? "Message" : "File"}, ${who}]: ${what}`;
}

/** "w" also lets the receiver save it in the shared folder; "accept --server-share" is refused without it. */
export const mayKeep = (flags: string): boolean => flags.startsWith("-") && flags.includes("w");

/** share-<seconds since 1970>-<serial>, as the shell makes them. */
export const shareId = (serial: number): string => `share-1792500775-${serial}`;

export const answerCommand = (accept: boolean, share: string): string =>
  accept ? `server file accept ${share} --server-share` : `server file decline ${share}`;

/** The first line the receiver's shell prints after that. */
export const answered = (accept: boolean, share: string, file: string): string =>
  accept ? `[Server] saved to server_shared/${file}` : `[Server] declined ${share}`;

/** Breaks a line for a screen so many letters wide: at spaces, then after a hyphen or slash. */
export function wrap(text: string, columns: number): string[] {
  const rows: string[] = [];
  let row = "";
  const parts = text.split(" ").flatMap((word, i) => {
    const bits = word.length > columns ? (word.match(/[^-/]*[-/]?/g) ?? []).filter(Boolean) : [word];
    return bits.map((bit, k) => (i > 0 && k === 0 ? ` ${bit}` : bit));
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

/** The last of these lines that a screen has room for. A line that would lose its beginning goes altogether, except the last one. */
export function fitting<T>(lines: ReadonlyArray<readonly T[]>, rows: number): T[] {
  let shown = (lines[lines.length - 1] ?? []).slice(-rows);
  for (let i = lines.length - 2; i >= 0; i--) {
    const line = lines[i] ?? [];
    if (line.length + shown.length > rows) break;
    shown = [...line, ...shown];
  }
  return shown;
}

/** How the lines of a file's page are shared out among its pieces, from 0 to 1. */
export function shares(bytes: number): Array<{ from: number; to: number }> {
  let from = 0;
  return pieces(bytes).map((size) => ({ from: from / bytes, to: (from += size) / bytes }));
}

/** Where the machines stand in the drawing: left, top, width, height. The host is EVERYONE. */
export type Box = readonly [number, number, number, number];
export const BOXES: ReadonlyArray<readonly [number, Box]> = [
  [ME, [64, 438, 512, 180]],
  [1, [8, 12, 232, 234]],
  [2, [400, 12, 232, 234]],
  [EVERYONE, [196, 288, 248, 98]],
];

/** What a thing let go of at this place is given to: a member, EVERYONE for the host, or nobody. */
export function targetAt(x: number, y: number): number | null {
  const found = BOXES.find(([, [left, top, width, height]]) => x >= left && x <= left + width && y >= top && y <= top + height);
  return found && found[0] !== ME ? found[0] : null;
}

const both = (members: readonly number[]): string => members.map(nameOf).join(" and ");

/** The line below the picture. */
export const hint = (kind: Kind): string =>
  `You are at ${nameOf(ME)}’s computer. Press another computer to send it the ${kind}, or press the host to reach everyone.`;

/** Why another file cannot go yet: it waits for an answer, or the last one is still being dealt with. */
export const busy = (members: readonly number[], file: string, waits: boolean): string =>
  !waits
    ? `${file} is still on its way or being answered. Try again in a moment.`
    : `${both(members)} ${members.length === 1 ? "has" : "have"} not answered yet. Accept or decline ${file} first.`;

export function report(parcel: Parcel): string {
  const typed = `You typed “${command(parcel)}”.`;
  const to = receivers(parcel.from, parcel.to);
  const all = parcel.to === EVERYONE;
  if (parcel.kind === "message") {
    return all
      ? `${typed} The host passed it to ${both(to)}. The sender gets no copy.`
      : `${typed} It went through the host to ${both(to)}. Nobody else got it.`;
  }
  const count = pieces(parcel.bytes).length;
  return `${typed} The file went through the host in ${count} pieces. ${both(to)} can accept or decline it.`;
}

export const answerReport = (accept: boolean, who: number, share: string): string =>
  `${nameOf(who)} typed “${answerCommand(accept, share)}”. ${accept ? "The file is saved in server_shared." : "The file is not kept."}`;
