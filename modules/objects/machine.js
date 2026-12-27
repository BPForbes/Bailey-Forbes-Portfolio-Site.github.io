import {
  add,
  arrived,
  cardAt,
  CARD,
  CLOCK,
  COLUMNS,
  DISK,
  DRIVER,
  emptyQueue,
  HINT,
  JOBS,
  KEYBOARD,
  kept,
  LANE_AT,
  laneAt,
  laneOf,
  LANES,
  lost,
  move,
  NETWORK,
  PART_TOP,
  PARTS,
  placeAlong,
  placed,
  plugged,
  pressed,
  route,
  SCREEN,
  SCREEN_ROWS,
  shown,
  stopped,
  take
} from "./machine-rules.js";
import { block, BLUE, BLUE_SIDE, box, coin, DARK, DARK_SIDE, FAINT, INK, OUTLINE, PAPER, STEEL, STEEL_SIDE } from "./flat.js";
import { between, clamp, ease, Spring, TAU } from "./stage.js";
const HEIGHT = 676;
const QUIET = 7;
const HURRY = 5;
const PACE = 250;
const KEPT = 0.35;
const OUT = 34;
const LOOSE = 8;
const DRAGGED = 9;
const TICK = 1;
const FAST = 0.24;
const KEYS = ["H", "E", "L", "O"];
const WORD = [0, 1, 2, 2, 3];
const TOP = 510;
const SIDE = 112;
const DESK = { x: 320, y: 306 };
const layer = (inside, name = "") => `<svg class="object-layer ${name}" viewBox="0 0 640 ${HEIGHT}" aria-hidden="true" focusable="false">${inside}</svg>`;
const lit = (x, y, name) => `<circle class="usb-light" ${name} cx="${x}" cy="${y}" r="5.5" stroke="${INK}" stroke-width="1.8"/>`;
const label = (x, y, text) => `<text x="${x}" y="${y}" font-size="20" font-weight="600" text-anchor="middle" fill="#10151c">${text}</text>`;
const WELL = DARK_SIDE;
const lanes = LANE_AT.map((x, i) => `
  ${label(x, 42, LANES[i] ?? "")}
  <path d="M${x - 74} 236V64Q${x - 74} 54 ${x - 64} 54H${x + 64}Q${x + 74} 54 ${x + 74} 64V236Z" fill="${WELL}"/>
  <path d="M${x - 26} 224L${x} 233L${x + 26} 224" fill="none" stroke="${FAINT}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
const wires = COLUMNS.map((_, part) => {
  const d = route(part, true).points.map((at, i) => `${i === 0 ? "M" : "L"}${at.x} ${i === 0 ? 372 : at.y}`).join("");
  return `<path d="${d}" stroke="${FAINT}" stroke-width="5"/>`;
}).join("");
const KERNEL = `
  ${block(18, 240, 598, 122, 10, 6, DARK_SIDE, DARK)}
  <text x="42" y="294" font-size="34" font-weight="700" fill="#fff">Kernel</text>
  <g fill="none" stroke-linejoin="round">${wires}</g>
  <g fill="${STEEL}">${Array.from({ length: 9 }, (_, i) => box(240 + i * 19, 243, 8, 114, 0, "")).join("")}</g>
  ${block(230, 249, 180, 102, 6, 3, STEEL_SIDE, STEEL)}
  ${box(240, 276, 160, 60, 4, `fill="${WELL}"`)}
  <text x="320" y="270" font-size="19" font-weight="600" text-anchor="middle" fill="#10151c">Processor</text>
  ${box(240, 340, 160, 6, 3, `fill="${DARK}"`)}`;
const tray = (part) => block((COLUMNS[part] ?? 0) - SIDE / 2, TOP, SIDE, SIDE, 9, 5, DARK_SIDE, DARK);
const [KX, SX, DX, NX, CX] = COLUMNS;
const SCREEN_PART = `${tray(SCREEN)}${box(SX - 47, TOP + 9, 94, 80, 4, `fill="${INK}"`)}`;
const DISK_PART = `${tray(DISK)}${box(DX - 50, TOP + 6, 100, 100, 7, `fill="${STEEL}" ${OUTLINE}`)}`;
const NETWORK_PART = `${tray(NETWORK)}
  <g fill="none" stroke="${FAINT}" stroke-width="2"><path d="M${NX - 36} ${TOP + 30}V${TOP + 6}M${NX - 24} ${TOP + 30}V${TOP + 6}M${NX - 12} ${TOP + 30}V${TOP + 6}M${NX} ${TOP + 30}V${TOP + 6}M${NX + 34} ${TOP + 62}V${TOP + 40}H${NX + 14}"/></g>
  ${box(NX - 44, TOP + 18, 56, 32, 3, `fill="${STEEL}" ${OUTLINE}`)}
  ${box(NX - 30, TOP + 62, 60, 45, 3, `fill="${STEEL}" ${OUTLINE}`)}<path d="M${NX - 22} ${TOP + 101}V${TOP + 78}H${NX - 11}V${TOP + 71}H${NX + 11}V${TOP + 78}H${NX + 22}V${TOP + 101}Z" fill="${INK}"/>
  <path d="${[-14, -7, 0, 7, 14].map((x) => `M${NX + x} ${TOP + 100}V${TOP + 90}`).join("")}" stroke="${STEEL}" stroke-width="3"/>`;
const CLOCK_PART = `${coin(CX, TOP + 56, 55, 5, STEEL_SIDE, STEEL)}<circle cx="${CX}" cy="${TOP + 56}" r="45" fill="${PAPER}" ${OUTLINE}/>
  <g stroke="${INK}">${Array.from({ length: 12 }, (_, i) => `<path d="M${CX + 38 * Math.sin(i * TAU / 12)} ${TOP + 56 - 38 * Math.cos(i * TAU / 12)}L${CX + (i % 3 ? 34 : 29) * Math.sin(i * TAU / 12)} ${TOP + 56 - (i % 3 ? 34 : 29) * Math.cos(i * TAU / 12)}" stroke-width="${i % 3 ? 2 : 4}"/>`).join("")}</g>`;
const BASE = `
  ${block(6, 6, 622, 656, 16, 5, STEEL_SIDE, STEEL)}
  ${lanes}${KERNEL}
  ${tray(KEYBOARD)}${SCREEN_PART}${DISK_PART}${NETWORK_PART}${CLOCK_PART}
  ${COLUMNS.map((x, i) => label(x, 649, PARTS[i] ?? "")).join("")}`;
const keyAt = (key) => ({ x: KX - 53.5 + key % 2 * 55, y: TOP + 2.5 + Math.floor(key / 2) * 55 });
const CAPS = KEYS.map((key, i) => {
  const { x, y } = keyAt(i);
  return `<g data-cap>${block(x + 2, y, 47, 45, 6, 4, STEEL_SIDE, PAPER)}<text x="${x + 25.5}" y="${y + 32}" font-size="27" font-weight="700" text-anchor="middle" fill="#10151c">${key}</text></g>`;
}).join("");
const SOCKETS = COLUMNS.map((x, part) => `
  ${box(x - 53, 361, 106, 21, 4, `fill="${DARK}" ${OUTLINE}`)}
  ${lit(x + 39, 371.5, `data-lamp="${part}"`)}`).join("");
const PLUGS = COLUMNS.map((x) => box(x - 30, 498, 60, 16, 3, `fill="${STEEL}" ${OUTLINE}`)).join("");
const DRIVER_FACE = `
  ${Array.from({ length: 7 }, (_, i) => box(13 + i * 12, 2, 7, 20, 0, `fill="${STEEL}" stroke="${INK}" stroke-width="1.4"`)).join("")}
  ${block(2, 14, 97, 70, 6, 4, BLUE_SIDE, BLUE)}
  <text x="51" y="52" font-size="21" font-weight="600" text-anchor="middle" fill="#fff">driver</text>
  ${box(15, 65, 70, 7, 0, `fill="${BLUE_SIDE}"`)}${box(15, 65, 70, 7, 0, 'class="machine-glow" data-glow fill="#ffffff"')}`;
const card = (name) => {
  const [w, h] = [CARD.width, CARD.height];
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false">
    ${block(1, 1, w - 6, h - 6, 4, 3, STEEL_SIDE, PAPER)}
    <path d="M2 2H11V${h - 6}H2Z" class="machine-strip"/>
    <text x="${(w + 9) / 2}" y="29" font-size="20.5" font-weight="600" text-anchor="middle" fill="#10151c">${name}</text></svg>`;
};
const pushes = [
  ["disk", DISK, "Read a block from the disk"],
  ["packet", NETWORK, "Let a packet come in from the network"],
  ["clock", CLOCK, "Hurry the clock for a moment"]
];
const area = (x, y, w, h) => `style="--x: ${x}; --y: ${y}; --bw: ${w}; --bh: ${h}"`;
const MARKUP = `
${layer(BASE, "machine-base")}
${layer(`<g data-ribbons fill="none"></g>${PLUGS}${CAPS}<g class="machine-letters" font-size="26">${Array.from({ length: SCREEN_ROWS }, (_, i) => `<text data-line x="${SX - 41}" y="${TOP + 32 + i * 25}"></text>`).join("")}</g>${box(242, 341.5, 156, 3, 1.5, 'data-done class="machine-done"')}
  ${lit(NX + 42, TOP + 22, "data-link")}${lit(SX + 39, TOP + 101.5, "data-power")}`)}
<div class="object-part machine-platter"></div>
<svg class="object-part machine-face" data-platter viewBox="-44 -44 88 88" aria-hidden="true" focusable="false"><g fill="none" stroke="${BLUE}" stroke-width="4"><path d="M0-36A36 36 0 0 1 33-14"/><path d="M-27 7A28 28 0 0 0-6 27"/><path d="M-36-8A37 37 0 0 1-24-28"/></g><circle r="14" fill="${STEEL}" ${OUTLINE}/><circle r="4" fill="${INK}"/></svg>
<svg class="object-part machine-arm" data-arm viewBox="-60 -14 74 28" aria-hidden="true" focusable="false"><path d="M4-9L-54-2.5V2.5L4 9Z" fill="${PAPER}" ${OUTLINE}/><circle r="10" fill="${PAPER}" ${OUTLINE}/><circle r="3.5" fill="${INK}"/></svg>
<svg class="object-part machine-hand" data-hand viewBox="-10 -44 20 60" aria-hidden="true" focusable="false"><path d="M-2.6 12L-1.4-36H1.4L2.6 12Z" fill="${BLUE}"/><circle r="5.5" fill="${INK}"/></svg>
${layer(COLUMNS.map((x, i) => i === CLOCK ? `<circle class="machine-off" data-off cx="${x}" cy="${TOP + 56}" r="55"/>` : box(x - SIDE / 2, TOP, SIDE, SIDE, 11, 'class="machine-off" data-off')).join(""))}
<div class="object-part machine-flash" data-flash></div>
${PARTS.map((name, i) => `<button type="button" class="machine-driver" data-driver aria-pressed="true" ${area((COLUMNS[i] ?? 0) - 52, DRIVER.top - 6, 104, 94)}><svg viewBox="0 0 104 94" aria-hidden="true" focusable="false">${DRIVER_FACE}</svg><span class="visually-hidden">${name} driver plugged in</span></button>`).join("")}
<div class="machine-signals" data-signals aria-hidden="true"></div>
${layer(SOCKETS)}
${KEYS.map((key, i) => `<button type="button" class="machine-push" data-key ${area(keyAt(i).x - 1.5, keyAt(i).y - 1.5, 55, 55)}><span class="visually-hidden">Press the key ${key}</span></button>`).join("")}
${pushes.map(([what, part, name]) => `<button type="button" class="machine-push" data-push="${what}" ${area((COLUMNS[part] ?? 0) - SIDE / 2, TOP, SIDE, SIDE)}><span class="visually-hidden">${name}</span></button>`).join("")}
${JOBS.map((job) => `<button type="button" class="machine-card" data-card>${card(job.name)}<span class="visually-hidden">${job.name} card. A press or the left and right arrows move it to another lane.</span></button>`).join("")}`;
const LOOKS = {
  letter: (letter) => `${box(-17, -17, 34, 34, 5, `fill="${PAPER}" stroke="${BLUE}" stroke-width="3"`)}<text y="8" font-size="25" font-weight="700" text-anchor="middle" fill="#10151c">${letter}</text>`,
  echo: (letter) => LOOKS.letter(letter),
  request: () => `<circle r="9" fill="${BLUE}" stroke="#fff" stroke-width="3"/>`,
  block: () => `${box(-26, -17, 52, 34, 4, `fill="${BLUE}" stroke="#fff" stroke-width="2.5"`)}<text y="7" font-size="20" font-weight="700" text-anchor="middle" fill="#fff">512</text>`,
  packet: () => `${box(-23, -16, 46, 32, 3, `fill="${PAPER}" stroke="${BLUE}" stroke-width="3"`)}<path d="M-22-14L0 4L22-14" fill="none" stroke="${BLUE}" stroke-width="3" stroke-linejoin="round"/>`,
  tick: () => `<circle r="6" fill="#fff" stroke="${BLUE}" stroke-width="3"/>`
};
const machine = {
  width: 640,
  height: HEIGHT,
  label: "Illustration: an opened-up computer. A keyboard, a screen, a disk, a network card and a clock, each with a driver to the kernel, and work waiting in four lanes above it.",
  markup: MARKUP,
  run(stage) {
    const drivers = stage.findAll("[data-driver]");
    const cards = stage.findAll("[data-card]");
    const keyButtons = stage.findAll("[data-key]");
    const caps = stage.findAll("[data-cap]");
    const glows = stage.findAll("[data-glow]");
    const lamps = stage.findAll("[data-lamp]");
    const covers = stage.findAll("[data-off]");
    const lines = stage.findAll("[data-line]");
    const link = stage.find("[data-link]");
    const power = stage.find("[data-power]");
    const done = stage.find("[data-done]");
    const platter = stage.find("[data-platter]");
    const arm = stage.find("[data-arm]");
    const clockHand = stage.find("[data-hand]");
    const lights = stage.find("[data-flash]");
    const signals = stage.find("[data-signals]");
    const ribbons = stage.find("[data-ribbons]");
    ribbons.innerHTML = COLUMNS.map(() => `<g><path stroke="${INK}" stroke-width="40"/><path stroke="${STEEL}" stroke-width="36"/>${[-9, 0, 9].map((x) => `<path stroke="${STEEL_SIDE}" stroke-width="2" transform="translate(${x} 0)"/>`).join("")}</g>`).join("");
    const ribbon = Array.from(ribbons.children).map((one) => Array.from(one.children));
    let quiet = 0;
    let wait = 0.5;
    let later = [];
    const after = (seconds, mine, run) => {
      later.push({ in: seconds, mine, run });
    };
    const out = PARTS.map(() => false);
    const seat = PARTS.map(() => ({ x: new Spring(0, 260, 22), y: new Spring(0, 260, 22) }));
    const glow = PARTS.map(() => 0);
    const loose = (part) => {
      const at2 = seat[part];
      return at2 !== void 0 && Math.hypot(at2.x.x, at2.y.x) > LOOSE;
    };
    let going = [];
    let text = "hello";
    let written = false;
    let flash = 0;
    let boost = 0;
    const press = KEYS.map(() => 0);
    const send = (what, part, up, mine, letter = "") => {
      const el = document.createElement("div");
      el.className = "object-part machine-signal";
      el.innerHTML = `<svg viewBox="-32 -32 64 64" focusable="false">${LOOKS[what](letter.toLowerCase())}</svg>`;
      el.style.opacity = "0";
      signals.append(el);
      going.push({ what, letter, mine, way: route(part, up), el, gone: 0, rests: what === "packet" ? KEPT : 0, fades: 1, lost: false });
    };
    const land = ({ what, letter, mine }) => {
      if (what !== "echo" && what !== "request") flash = 1;
      if (what === "letter") after(0.12, mine, () => send("echo", SCREEN, false, mine, letter));
      else if (what === "request") {
        boost = 1;
        after(0.45, mine, () => send("block", DISK, true, mine));
      } else {
        if (what === "echo") {
          text = kept(text + letter.toLowerCase());
          written = false;
        }
        if (mine && what !== "tick") stage.say(arrived(what, letter));
      }
    };
    const key = (which, mine) => {
      press[which] = 1;
      send("letter", KEYBOARD, true, mine, KEYS[which] ?? "");
    };
    const read = (mine) => send("request", DISK, false, mine);
    const packet = (mine) => send("packet", NETWORK, true, mine);
    let turned = 0;
    const hand = new Spring(0, 500, 26);
    let untilTick = 0.4;
    let hurried = 0;
    const tick = (mine) => {
      turned += 1;
      hand.to = turned * TAU / 12;
      send("tick", CLOCK, true, mine);
    };
    const queue = emptyQueue();
    const at = JOBS.map((job) => ({ x: new Spring(LANE_AT[job.lane] ?? 0, 190, 23), y: new Spring(100, 190, 23), size: new Spring(1, 240, 22) }));
    let working = { job: 0, long: 2.2, age: 0.8 };
    const away = JOBS.map(() => 0);
    let rest = 0;
    let awaited = null;
    let held = null;
    JOBS.forEach((job, i) => {
      if (i !== working?.job) add(queue, i, job.lane);
    });
    const settle = () => queue.forEach((lane, which) => lane.forEach((job, place) => {
      const spring = at[job];
      if (!spring) return;
      spring.x.to = LANE_AT[which] ?? 0;
      spring.y.to = cardAt(place, lane.length);
      spring.size.to = 1;
    }));
    const jump = (job) => {
      const spring = at[job];
      if (!spring) return;
      for (const one of [spring.x, spring.y]) {
        one.x = one.to;
        one.v = 0;
      }
    };
    const lay = (job) => {
      const spring = at[job];
      if (!spring) return;
      spring.x.to = DESK.x;
      spring.y.to = DESK.y;
    };
    settle();
    lay(0);
    JOBS.forEach((_, i) => jump(i));
    const takePart = () => {
      quiet = QUIET;
      later = later.filter((one) => one.mine);
      stage.touched();
    };
    const doing = () => later.some((one) => one.mine) || going.some((one) => one.mine) || held !== null || drag !== null || hurried > 0;
    keyButtons.forEach((button, which) => button.addEventListener("click", () => {
      takePart();
      key(which, true);
      stage.touched();
    }));
    stage.findAll("[data-push]").forEach((button) => button.addEventListener("click", () => {
      takePart();
      const what = button.dataset["push"];
      if (what === "disk") read(true);
      else if (what === "packet") packet(true);
      else {
        hurried = loose(CLOCK) ? 0 : 8;
        untilTick = FAST;
        if (hurried > 0) stage.say(arrived("tick"));
        tick(true);
      }
      stage.touched();
    }));
    let drag = null;
    let dragged = false;
    const plug = (part, isOut) => {
      const [button, place] = [drivers[part], seat[part]];
      if (!button || !place) return;
      const changed = out[part] !== isOut;
      out[part] = isOut;
      place.x.to = 0;
      place.y.to = isOut ? OUT : 0;
      button.setAttribute("aria-pressed", String(!isOut));
      if (changed) stage.say(plugged(part, isOut));
    };
    drivers.forEach((button, part) => {
      const place = seat[part];
      if (!place) return;
      button.addEventListener("click", (event) => {
        if (dragged && event.detail !== 0) return;
        takePart();
        plug(part, out[part] !== true);
        stage.touched();
      });
      stage.hold({
        grip: button,
        button,
        down(from) {
          dragged = false;
          if (!drag) drag = { part, from, x: place.x.x, y: place.y.x, moved: false };
        },
        move(to) {
          if (drag?.part !== part) return;
          const [x, y] = [to.x - drag.from.x, to.y - drag.from.y];
          if (!drag.moved && Math.hypot(x, y) < DRAGGED) return;
          if (!drag.moved) takePart();
          drag.moved = dragged = true;
          place.x.x = place.x.to = clamp(drag.x + x, -46, 46);
          place.y.x = place.y.to = clamp(drag.y + y, -2, 62);
          place.x.v = place.y.v = 0;
          if (stage.calm) draw();
        },
        up(gone) {
          if (drag?.part !== part) return;
          const { moved } = drag;
          drag = null;
          if (!moved) return;
          takePart();
          const far = Math.hypot(place.x.x, place.y.x);
          plug(part, gone ? out[part] === true : far > (out[part] ? 20 : 14));
        },
        press() {
        },
        nudge(_, y) {
          if (y === 0) return;
          takePart();
          plug(part, y > 0);
        }
      });
    });
    const put = (job, lane) => {
      takePart();
      if (laneOf(queue, job) < 0) {
        stage.say(working?.job === job ? `The processor is busy with ${JOBS[job]?.name}.` : `${JOBS[job]?.name} is done for now. It comes back.`);
        return;
      }
      move(queue, job, lane);
      awaited = job;
      settle();
      stage.say(placed(queue, job));
      stage.touched();
    };
    cards.forEach((button, job) => {
      const spring = at[job];
      if (!spring) return;
      button.addEventListener("click", (event) => {
        if (dragged && event.detail !== 0) return;
        put(job, pressed(Math.max(0, laneOf(queue, job))));
      });
      stage.hold({
        grip: button,
        button,
        down(from) {
          dragged = false;
          if (!held && laneOf(queue, job) >= 0) held = { job, x: spring.x.x, y: spring.y.x, from, moved: false };
        },
        move(to, finger) {
          if (held?.job !== job) return;
          const [x, y] = [to.x - held.from.x, to.y - held.from.y];
          if (!held.moved && (Math.hypot(x, y) < DRAGGED || finger && Math.abs(y) > Math.abs(x))) return;
          if (!held.moved) takePart();
          held.moved = dragged = true;
          spring.x.x = clamp(held.x + x, 74, 566);
          spring.y.x = clamp(held.y + y, 30, 330);
          spring.x.v = spring.y.v = 0;
          if (stage.calm) draw();
        },
        up(gone) {
          if (held?.job !== job) return;
          const { moved } = held;
          held = null;
          if (!moved) return;
          const lane = gone ? null : laneAt(spring.x.x, spring.y.x);
          if (lane !== null) put(job, lane);
          else takePart();
        },
        press() {
        },
        nudge(x, y) {
          const lane = laneOf(queue, job);
          put(job, lane < 0 ? 0 : clamp(lane + (x || y), 0, LANES.length - 1));
        }
      });
    });
    stage.say(HINT);
    const story = () => {
      const which = Math.random();
      if (which < 0.45) {
        let when = 0;
        WORD.forEach((letter) => {
          after(when, false, () => key(letter, false));
          when += between(0.32, 0.75);
        });
        wait = when + between(1.2, 2.6);
      } else {
        if (which < 0.75) packet(false);
        else read(false);
        wait = between(1.8, 3.4);
      }
    };
    const work = (dt) => {
      away.forEach((left, job) => {
        if (left <= 0) return;
        const soon = document.activeElement === cards[job] ? Math.min(left, 0.5) : left;
        away[job] = Math.max(0, soon - dt);
        if (away[job] !== 0) return;
        add(queue, job, JOBS[job]?.lane ?? 0);
        settle();
        jump(job);
      });
      if (working) {
        working.age += dt;
        if (working.age < working.long) return;
        const spring = at[working.job];
        if (spring) spring.size.to = 0;
        away[working.job] = between(2.5, 5);
        working = null;
        rest = 0.3;
      } else if ((rest -= dt) <= 0) {
        const job = take(queue, held?.job);
        if (job === null) return;
        working = { job, long: between(1.7, 2.6), age: -0.35 };
        if (awaited === job) {
          if (quiet > 0) stage.say(`It is ${JOBS[job]?.name}\u2019s turn. The processor has taken the card.`);
          awaited = null;
        }
        settle();
        lay(job);
      }
    };
    let turn = 0;
    let reach = 0;
    const seen = { rows: "", ribbons: PARTS.map(() => "") };
    const draw = () => {
      const unit = stage.el.clientWidth / 640;
      const move2 = (x, y) => `translate(${(x * unit).toFixed(2)}px, ${(y * unit).toFixed(2)}px)`;
      platter.style.transform = `rotate(${turn.toFixed(3)}rad)`;
      arm.style.transform = `rotate(${(0.34 + reach * 0.16).toFixed(3)}rad)`;
      clockHand.style.transform = `rotate(${hand.x.toFixed(3)}rad)`;
      press.forEach((down, i) => {
        const by = `translate(0 ${(down * 4).toFixed(1)})`;
        if (caps[i]?.getAttribute("transform") !== by) caps[i]?.setAttribute("transform", by);
      });
      seat.forEach((place, part) => {
        const [x, y, off] = [place.x.x, place.y.x, loose(part)];
        const button = drivers[part];
        if (button) button.style.transform = `${move2(x, y)} rotate(${(clamp(y / OUT, 0, 1) * (part % 2 ? 3.5 : -3.5) + x * 0.08).toFixed(2)}deg)`;
        lamps[part]?.classList.toggle("is-on", !off);
        lamps[part]?.classList.toggle("is-wrong", off);
        covers[part]?.classList.toggle("is-shown", off);
        glows[part]?.style.setProperty("opacity", (off ? 0 : glow[part] ?? 0).toFixed(2));
        const column = COLUMNS[part] ?? 0;
        const [top, end] = [DRIVER.bottom - 8 + y, TOP + 4];
        const slack = (top + end) / 2;
        const d = `M${(column + x).toFixed(1)} ${top.toFixed(1)}C${(column + x).toFixed(1)} ${slack.toFixed(1)} ${column} ${slack.toFixed(1)} ${column} ${Math.max(end, top + 1).toFixed(1)}`;
        if (d !== seen.ribbons[part]) {
          seen.ribbons[part] = d;
          ribbon[part]?.forEach((path) => path.setAttribute("d", d));
        }
      });
      power.classList.toggle("is-on", !loose(SCREEN));
      link.classList.toggle("is-on", !loose(NETWORK) && (stage.calm || stage.t % 0.9 < 0.6));
      const cursor = stage.calm || stage.t % 1.1 < 0.62 ? "\u2588" : "";
      const rows = loose(SCREEN) ? [] : shown(text);
      const all = `${rows.join("|")}${rows.length ? cursor : ""}`;
      if (!written || all !== seen.rows) {
        written = true;
        seen.rows = all;
        lines.forEach((line, i) => {
          line.textContent = (rows[i] ?? "") + (rows.length > 0 && i === rows.length - 1 ? cursor : "");
        });
      }
      for (const one of going) {
        const place = placeAlong(one.way.points, one.gone);
        const size = clamp(Math.min(one.gone / 14, 1), 0.2, 1) * (one.lost ? 1 : one.fades);
        one.el.style.opacity = clamp(one.fades * 2, 0, 1).toFixed(2);
        one.el.style.transform = `${move2(place.x, place.y)} scale(${size.toFixed(2)})`;
        one.el.classList.toggle("is-lost", one.lost);
      }
      const share = working ? clamp(working.age / working.long, 0, 1) : 0;
      done.setAttribute("transform", `translate(242 0) scale(${Math.max(1e-3, share).toFixed(3)} 1) translate(-242 0)`);
      cards.forEach((button, job) => {
        const spring = at[job];
        if (!spring) return;
        const inHand = held?.job === job && held.moved;
        const size = Math.max(0, spring.size.x) * (inHand ? 1.06 : 1);
        const drift = laneOf(queue, job) < 0 || inHand || stage.calm ? 0 : Math.sin(stage.t * 1.3 + job * 1.7) * 1.2;
        button.style.transform = `${move2(spring.x.x - CARD.width / 2, spring.y.x - CARD.height / 2 + drift)} scale(${size.toFixed(3)})`;
        button.style.opacity = clamp(size * 1.6 - 0.2, 0, 1).toFixed(2);
        button.style.zIndex = inHand ? "3" : working?.job === job ? "2" : "";
        button.classList.toggle("is-working", working?.job === job);
        button.classList.toggle("is-away", (away[job] ?? 0) > 0);
      });
      lights.style.opacity = flash.toFixed(2);
    };
    return {
      lead: 3,
      step(real) {
        const dt = stage.calm ? real * HURRY : real;
        if (doing()) {
          quiet = QUIET;
          if (!stage.auto && !stage.calm) stage.touched();
        } else quiet -= dt;
        if (stage.auto) {
          if (quiet <= 0 && (wait -= dt) <= 0) story();
          work(dt);
        }
        if (hurried > 0 || stage.auto && !loose(CLOCK)) {
          untilTick -= dt;
          if (untilTick <= 0) {
            const mine = hurried > 0;
            if (mine) hurried = loose(CLOCK) ? 0 : hurried - 1;
            untilTick = hurried > 0 ? FAST : TICK;
            tick(mine);
          }
        }
        const due = later.filter((one) => (one.in -= dt) <= 0);
        later = later.filter((one) => one.in > 0);
        due.forEach((one) => one.run());
        const busy = PARTS.map(() => 0);
        const now = going;
        going = [];
        for (const one of now) {
          const { way } = one;
          if (one.fades < 1) {
            one.fades -= dt * (one.lost ? 1.5 : 7);
          } else if (stopped(way, one.gone, loose(way.part))) {
            one.lost = true;
            one.fades = 0.99;
            if (one.mine) stage.say(lost(one.what, one.letter));
          } else {
            const inside = one.gone > way.from && one.gone < way.to;
            if (inside) busy[way.part] = 1;
            if (one.gone > (way.from + way.to) / 2 && one.rests > 0) one.rests -= dt;
            else one.gone += PACE * dt;
            if (one.gone >= way.long) {
              one.fades = 0.99;
              land(one);
            }
          }
          if (one.fades > 0) going.push(one);
          else one.el.remove();
        }
        glow.forEach((value, part) => {
          glow[part] = ease(value, busy[part] ?? 0, busy[part] ? 26 : 7, dt);
        });
        const running = !loose(DISK);
        boost = ease(boost, 0, 0.9, dt);
        if (!stage.calm) turn += running && (stage.auto || boost > 0.05) ? (2.6 + boost * 15) * dt : 0;
        reach = ease(reach, boost > 0.25 ? 1 : 0.4 * Math.sin(Math.floor(stage.t / 1.7) * 2.4), 9, dt);
        flash = ease(flash, 0, 6, dt);
        hand.step(real);
        press.forEach((down, i) => {
          press[i] = ease(down, 0, 9, dt);
        });
        seat.forEach((place, part) => {
          if (drag?.part === part && drag.moved) return;
          place.x.step(real);
          place.y.step(real);
        });
        at.forEach((spring, job) => {
          if (!(held?.job === job && held.moved)) {
            spring.x.step(real);
            spring.y.step(real);
          }
          spring.size.step(real);
        });
      },
      draw
    };
  }
};
export {
  machine
};
