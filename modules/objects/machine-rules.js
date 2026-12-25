const LANES = ["Urgent", "Normal", "Background", "Idle"];
const JOBS = [
  { name: "Watchdog", lane: 0 },
  { name: "Screen", lane: 1 },
  { name: "Memory", lane: 2 },
  { name: "Network", lane: 2 },
  { name: "Checkpoint", lane: 3 }
];
const emptyQueue = () => LANES.map(() => []);
const laneOf = (queue, job) => queue.findIndex((lane) => lane.includes(job));
function add(queue, job, lane) {
  if (laneOf(queue, job) < 0) queue[lane]?.push(job);
}
function take(queue, held = -1) {
  for (const lane of queue) {
    const at = lane.findIndex((job) => job !== held);
    if (at >= 0) return lane.splice(at, 1)[0] ?? null;
  }
  return null;
}
function move(queue, job, lane) {
  const from = laneOf(queue, job);
  if (from < 0 || from === lane || !queue[lane]) return false;
  queue[from]?.splice(queue[from]?.indexOf(job) ?? 0, 1);
  queue[lane]?.push(job);
  return true;
}
function ahead(queue, job) {
  const lane = laneOf(queue, job);
  if (lane < 0) return 0;
  return queue.slice(0, lane).reduce((sum, one) => sum + one.length, 0) + (queue[lane]?.indexOf(job) ?? 0);
}
const pressed = (lane) => (lane + LANES.length - 1) % LANES.length;
const PARTS = ["Keyboard", "Screen", "Disk", "Network", "Clock"];
const [KEYBOARD, SCREEN, DISK, NETWORK, CLOCK] = [0, 1, 2, 3, 4];
const CALLED = ["keyboard", "screen", "disk", "network", "clock"];
const COLUMNS = [80, 200, 320, 440, 560];
const LANE_AT = [92, 244, 396, 548];
const PART_TOP = 522;
const DRIVER = { top: 378, bottom: 466 };
const BUS = 342;
const PROCESSOR = { left: 226, right: 414, bottom: 350 };
const lengthOf = (points) => points.reduce((sum, at, i) => {
  const before = points[i - 1];
  return before ? sum + Math.hypot(at.x - before.x, at.y - before.y) : 0;
}, 0);
function route(part, up) {
  const x = COLUMNS[part] ?? COLUMNS[DISK];
  const end = x < PROCESSOR.left ? [{ x, y: BUS }, { x: PROCESSOR.left, y: BUS }] : x > PROCESSOR.right ? [{ x, y: BUS }, { x: PROCESSOR.right, y: BUS }] : [{ x, y: PROCESSOR.bottom }];
  const points = [{ x, y: PART_TOP }, ...end];
  const long = lengthOf(points);
  const [near, far] = [PART_TOP - DRIVER.bottom, PART_TOP - DRIVER.top];
  return up ? { part, points, long, from: near, to: far } : { part, points: points.reverse(), long, from: long - far, to: long - near };
}
const stopped = (way, gone, out) => out && gone >= way.from && gone <= way.to;
function placeAlong(points, gone) {
  let left = Math.max(0, gone);
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1], points[i]];
    if (!from || !to) break;
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    if (left <= long) return { x: from.x + (to.x - from.x) * left / long, y: from.y + (to.y - from.y) * left / long };
    left -= long;
  }
  return points[points.length - 1] ?? { x: 0, y: 0 };
}
const HINT = "Press a key, the disk, the network card or the clock. Pull out a driver, or move a card to another lane.";
function arrived(what, letter = "") {
  switch (what) {
    case "echo":
      return `Your ${letter} went through the keyboard\u2019s driver and the kernel, and the screen\u2019s driver showed it.`;
    case "block":
      return "The kernel asked the disk for a block, and 512 bytes came back.";
    case "packet":
      return "A packet came in. The network driver passed it to the kernel.";
    case "tick":
      return "The clock ticks faster for a moment. Each tick goes into the kernel.";
  }
}
function lost(what, letter = "") {
  switch (what) {
    case "letter":
      return `The keyboard\u2019s driver is out, so your ${letter} never reached the kernel.`;
    case "echo":
      return `The kernel has your ${letter}, but the screen\u2019s driver is out, so nothing shows.`;
    case "request":
      return "The kernel asked for a block, but the disk\u2019s driver is out.";
    case "block":
      return "The disk\u2019s driver is out, so the block never reached the kernel.";
    case "packet":
      return "A packet came in, but the network driver is out, so it stopped there.";
    case "tick":
      return "The clock\u2019s driver is out, so no tick reaches the kernel.";
  }
}
const plugged = (part, out) => out ? `The ${CALLED[part]} driver is out. The kernel cannot reach the ${part === NETWORK ? "network card" : CALLED[part]}, and everything else goes on.` : `The ${CALLED[part]} driver is back in, and the ${part === NETWORK ? "network card" : CALLED[part]} works again.`;
function placed(queue, job) {
  const [name, lane, before] = [JOBS[job]?.name ?? "", laneOf(queue, job), ahead(queue, job)];
  const where = `${name} is in the ${(LANES[lane] ?? "").toLowerCase()} lane.`;
  return before === 0 ? `${where} It goes next.` : `${where} ${before} ${before === 1 ? "card goes" : "cards go"} first.`;
}
const SCREEN_ROWS = 3;
const SCREEN_COLUMNS = 5;
function shown(text) {
  const rows = [];
  for (let i = 0; i <= text.length; i += SCREEN_COLUMNS) rows.push(text.slice(i, i + SCREEN_COLUMNS));
  return rows.slice(-SCREEN_ROWS);
}
function kept(text) {
  const rows = Math.floor(text.length / SCREEN_COLUMNS) + 1;
  return text.slice(Math.max(0, rows - SCREEN_ROWS) * SCREEN_COLUMNS);
}
const LANE_TOP = 62;
const CARD = { width: 138, height: 48, step: 54 };
const cardAt = (place, count) => {
  const step = Math.min(CARD.step, 2 * CARD.step / Math.max(1, count - 1));
  return LANE_TOP + 2 * CARD.step + CARD.height / 2 - place * step;
};
function laneAt(x, y) {
  if (y > 250 || y < -40 || x < -20 || x > 660) return null;
  return LANE_AT.reduce((best, at, lane) => Math.abs(at - x) < Math.abs((LANE_AT[best] ?? 0) - x) ? lane : best, 0);
}
export {
  BUS,
  CARD,
  CLOCK,
  COLUMNS,
  DISK,
  DRIVER,
  HINT,
  JOBS,
  KEYBOARD,
  LANES,
  LANE_AT,
  LANE_TOP,
  NETWORK,
  PARTS,
  PART_TOP,
  SCREEN,
  SCREEN_COLUMNS,
  SCREEN_ROWS,
  add,
  ahead,
  arrived,
  cardAt,
  emptyQueue,
  kept,
  laneAt,
  laneOf,
  lost,
  move,
  placeAlong,
  placed,
  plugged,
  pressed,
  route,
  shown,
  stopped,
  take
};
