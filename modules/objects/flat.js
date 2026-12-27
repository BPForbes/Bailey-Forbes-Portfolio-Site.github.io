const INK = "#16233d";
const STEEL = "#cfd7e3";
const STEEL_SIDE = "#8d9ab0";
const DARK = "#2f3d59";
const DARK_SIDE = "#1e2a42";
const PAPER = "#fbfcfe";
const BLUE = "#1f5fd0";
const BLUE_SIDE = "#123f92";
const FAINT = "#8b98ad";
const LINE = 2;
const OUTLINE = `stroke="${INK}" stroke-width="${LINE}" stroke-linejoin="round"`;
const box = (x, y, w, h, r, rest) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${rest}/>`;
const at = (value) => String(Math.round(value * 100) / 100);
function sideOf(x, y, w, h, r, deep) {
  const slant = r * Math.SQRT1_2;
  const [topX, topY] = [x + w - r + slant, y + r - slant];
  const [footX, footY] = [x + r - slant, y + h - r + slant];
  const [right, foot] = [x + w + deep, y + h + deep];
  const arc = `A${at(r)} ${at(r)} 0 0 1`;
  return [
    `M${at(topX)} ${at(topY)}L${at(topX + deep)} ${at(topY + deep)}${arc} ${at(right)} ${at(y + r + deep)}`,
    `V${at(foot - r)}${arc} ${at(right - r)} ${at(foot)}H${at(x + r + deep)}`,
    `${arc} ${at(footX + deep)} ${at(footY + deep)}L${at(footX)} ${at(footY)}Z`
  ].join("");
}
const block = (x, y, w, h, r, deep, side, face) => `<path d="${sideOf(x, y, w, h, r, deep)}" fill="${side}" ${OUTLINE}/>${box(x, y, w, h, r, `fill="${face}" ${OUTLINE}`)}`;
const coin = (x, y, r, deep, side, face) => block(x - r, y - r, r * 2, r * 2, r, deep, side, face);
export {
  BLUE,
  BLUE_SIDE,
  DARK,
  DARK_SIDE,
  FAINT,
  INK,
  LINE,
  OUTLINE,
  PAPER,
  STEEL,
  STEEL_SIDE,
  block,
  box,
  coin,
  sideOf
};
