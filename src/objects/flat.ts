/**
 * How the objects are drawn: flat colour, one outline, and one plain side where
 * a thing is thick. No gradients, shine, grain or shadows.
 *
 * Blue marks what moves, or what a visitor can move. What stays put is steel,
 * dark or paper. A colour that means something keeps it: a department's keys, a
 * file's paper, green for right and red for wrong. These are the colours of
 * things, not of the page, so they are the same in the light and the dark.
 *
 * Flinstone's hard drive is the one exception, and has its own materials
 * (disk.ts).
 */
export const INK = "#16233d";
export const STEEL = "#cfd7e3";
export const STEEL_SIDE = "#8d9ab0";
export const DARK = "#2f3d59";
export const DARK_SIDE = "#1e2a42";
export const PAPER = "#fbfcfe";
export const BLUE = "#1f5fd0";
export const BLUE_SIDE = "#123f92";
/** Lines on something dark, and lines on paper. */
export const FAINT = "#8b98ad";
/** The weight of every outline, in units of the drawing. */
export const LINE = 2;

export const OUTLINE = `stroke="${INK}" stroke-width="${LINE}" stroke-linejoin="round"`;

export const box = (x: number, y: number, w: number, h: number, r: number, rest: string): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${rest}/>`;

const at = (value: number): string => String(Math.round(value * 100) / 100);

/** What shows of a rounded box's thickness, seen from the upper left. */
export function sideOf(x: number, y: number, w: number, h: number, r: number, deep: number): string {
  // The two places where the edge runs the way the box is deep.
  const slant = r * Math.SQRT1_2;
  const [topX, topY] = [x + w - r + slant, y + r - slant];
  const [footX, footY] = [x + r - slant, y + h - r + slant];
  const [right, foot] = [x + w + deep, y + h + deep];
  const arc = `A${at(r)} ${at(r)} 0 0 1`;
  return [
    `M${at(topX)} ${at(topY)}L${at(topX + deep)} ${at(topY + deep)}${arc} ${at(right)} ${at(y + r + deep)}`,
    `V${at(foot - r)}${arc} ${at(right - r)} ${at(foot)}H${at(x + r + deep)}`,
    `${arc} ${at(footX + deep)} ${at(footY + deep)}L${at(footX)} ${at(footY)}Z`,
  ].join("");
}

/** A thing with some thickness: one side, one face, one outline. */
export const block = (x: number, y: number, w: number, h: number, r: number, deep: number, side: string, face: string): string =>
  `<path d="${sideOf(x, y, w, h, r, deep)}" fill="${side}" ${OUTLINE}/>${box(x, y, w, h, r, `fill="${face}" ${OUTLINE}`)}`;

export const coin = (x: number, y: number, r: number, deep: number, side: string, face: string): string =>
  block(x - r, y - r, r * 2, r * 2, r, deep, side, face);
