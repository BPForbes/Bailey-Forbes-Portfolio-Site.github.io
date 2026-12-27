import {
  answerCommand,
  answered,
  answerReport,
  arrival,
  BOXES,
  busy,
  command,
  EVERYONE,
  fitting,
  hint,
  ME,
  PEOPLE,
  receivers,
  report,
  shareId,
  shares,
  targetAt,
  wrap
} from "./room-rules.js";
import { block, BLUE, BLUE_SIDE, box, DARK, DARK_SIDE, FAINT, INK, LINE as WEIGHT, OUTLINE, PAPER, STEEL, STEEL_SIDE } from "./flat.js";
import { between, clamp, ease, Spring } from "./stage.js";
const HEIGHT = 650;
const QUIET = 7;
const HURRY = 6;
const TYPING = 38;
const PACE = 300;
const RELAY = 0.22;
const APART = 0.34;
const PAGE = { width: 70, height: 92 };
const LETTERS = 18.5;
const LINE = 22.5;
const FILE = { what: "report.txt", bytes: 1500 };
const TEXTS = ["Build is ready", "All tests pass", "Lunch at noon", "See you at ten"];
const FILES = [FILE, { what: "notes.txt", bytes: 1e3 }, { what: "plan.txt", bytes: 700 }];
const SCREENS = [
  { x: 97, y: 474, columns: 40, rows: 4 },
  { x: 30, y: 48, columns: 17, rows: 6 },
  { x: 422, y: 48, columns: 17, rows: 6 }
];
const CABLES = [
  [{ x: 320, y: 500 }, { x: 320, y: 336 }],
  [{ x: 124, y: 150 }, { x: 124, y: 269 }, { x: 262, y: 269 }, { x: 262, y: 336 }],
  [{ x: 516, y: 150 }, { x: 516, y: 269 }, { x: 378, y: 269 }, { x: 378, y: 336 }]
];
const TRAYS = [{ x: 540, y: 350 }, { x: 281, y: 118 }, { x: 359, y: 118 }];
const HOME = { x: 106, y: 352 };
const layer = (inside, name = "") => `<svg class="object-layer ${name}" viewBox="0 0 640 ${HEIGHT}" aria-hidden="true" focusable="false">${inside}</svg>`;
const through = (points) => points.map((at, i) => {
  const [before, after] = [points[i - 1], points[i + 1]];
  if (!before || !after) return `${i === 0 ? "M" : "L"}${at.x} ${at.y}`;
  const near = (to) => {
    const long = Math.hypot(to.x - at.x, to.y - at.y);
    return `${at.x + (to.x - at.x) / long * 14} ${at.y + (to.y - at.y) / long * 14}`;
  };
  return `L${near(before)}Q${at.x} ${at.y} ${near(after)}`;
}).join("");
const cable = (points) => {
  const d = through(points);
  return `<path d="${d}" stroke="${INK}" stroke-width="${7 + WEIGHT * 2}"/><path d="${d}" stroke="${STEEL}" stroke-width="7"/><path class="room-live" data-live d="${d}" stroke-width="7"/>`;
};
const glass = (member, x, y, width, height) => {
  const screen = SCREENS[member];
  if (!screen) return "";
  return `
    ${box(x, y, width, height, 4, `fill="${INK}"`)}
    <g class="room-text" font-size="${LETTERS}">${Array.from({ length: screen.rows }, (_, row) => `<text data-row="${member}" x="${screen.x}" y="${screen.y + row * LINE}"></text>`).join("")}</g>`;
};
const light = (x, y, name = "is-on") => `<circle class="usb-light ${name}" cx="${x}" cy="${y}" r="5" stroke="${INK}" stroke-width="1.6"/>`;
const monitor = (member, x) => `
  <g transform="translate(${x} 0)">
    <path d="M84 196H140L146 234H78Z" fill="${STEEL_SIDE}" ${OUTLINE}/>
    ${block(50, 231, 124, 10, 4, 3, STEEL_SIDE, STEEL)}
    ${block(1, 15, 222, 184, 10, 5, STEEL_SIDE, STEEL)}
  </g>
  ${glass(member, x + 10, 25, 204, 142)}
  <text x="${x + 16}" y="191" font-size="21" font-weight="600" fill="#10151c">${PEOPLE[member]}</text>${light(x + 204, 184)}`;
const LAPTOP = `
  ${block(79, 440, 482, 162, 10, 4, STEEL_SIDE, STEEL)}
  ${glass(ME, 88, 449, 464, 102)}
  <text x="96" y="580" font-size="21" font-weight="600" fill="#10151c">${PEOPLE[ME]}</text>${light(540, 573)}
  <path d="M70 598H570L598 626H42Z" fill="${STEEL}" ${OUTLINE}/>
  <path d="M88 606H552L566 619H74Z" fill="${DARK}"/><path d="M80 612.5H560" stroke="${STEEL}" stroke-width="1.5"/><path d="${Array.from({ length: 23 }, (_, i) => `M${106 + i * 19.5} 606L${94 + i * 20.5} 619`).join("")}" stroke="${STEEL}" stroke-width="1.5"/>
  <path d="M42 626H598V632Q598 638 592 638H48Q42 638 42 632Z" fill="${STEEL_SIDE}" ${OUTLINE}/>`;
const LAMPS = [320, 262, 378];
const HOST = `
  ${block(200, 293, 240, 84, 8, 5, DARK_SIDE, DARK)}
  <text x="228" y="329" font-size="23" font-weight="700" fill="#fff">Host</text>
  <path d="${[0, 1, 2, 3, 4, 5, 6].map((i) => `M${318 + i * 15} 312V330`).join("")}" stroke="${FAINT}" stroke-width="3"/>
  ${box(229, 341, 182, 27, 3, `fill="${INK}"`)}
  <text class="room-text" x="237" y="361" font-size="18.5" fill="#cfe0ff">10.0.2.15:7777</text>
  ${LAMPS.map((x, i) => `<circle data-lamp class="room-lamp" cx="${x}" cy="${i === 0 ? 377 : 293}" r="6" stroke="${INK}" stroke-width="2"/>`).join("")}`;
const ENVELOPE = `
  ${block(-31, -21, 62, 42, 3, 3, STEEL_SIDE, PAPER)}<path d="M-30-20L0 5L30-20" fill="none" ${OUTLINE}/>
  <circle cy="5" r="7" fill="${BLUE}" ${OUTLINE}/>`;
const OFFER = `
  ${block(-33, -18, 64, 33, 3, 3, BLUE_SIDE, BLUE)}<text x="-1" y="5" font-size="19" font-weight="600" text-anchor="middle" fill="#fff">offer</text>`;
const WRITING = [0.12, 0.33, 0.42, 0.57, 0.66, 0.81, 0.9];
const strip = (from, to, number) => {
  const [w, top, high] = [PAGE.width, (from - 0.5) * PAGE.height, (to - from) * PAGE.height - 1.5];
  return `
    ${box(-w / 2, top, w, high, 1.5, `fill="${PAPER}" ${OUTLINE}`)}${box(-w / 2, top, 24, high, 1.5, `fill="${BLUE}" ${OUTLINE}`)}
    <text x="${-w / 2 + 12}" y="${top + high / 2 + 6.6}" font-size="18.5" font-weight="700" text-anchor="middle" fill="#fff">${number}</text>
    ${WRITING.filter((at) => at > from && at < to).map((at) => `<path d="M${-w / 2 + 31} ${(at - 0.5) * PAGE.height}H${w / 2 - 6}" stroke="${FAINT}" stroke-width="3"/>`).join("")}`;
};
const page = (w, h, name = "") => {
  const [x, y, fold] = [-w / 2, -h / 2, w * 0.22];
  const sheet = `M${x + 4} ${y}H${-x - fold}L${-x} ${y + fold}V${-y - 4}Q${-x} ${-y} ${-x - 4} ${-y}H${x + 4}Q${x} ${-y} ${x} ${-y - 4}V${y + 4}Q${x} ${y} ${x + 4} ${y}Z`;
  const first = name === "" ? 0.3 : 0.5;
  const rows = name === "" ? 5 : 3;
  return `
    <path d="${sheet}" fill="${PAPER}" ${OUTLINE}/><path d="M${-x - fold} ${y}V${y + fold}H${-x}Z" fill="${STEEL}" ${OUTLINE}/>
    <rect x="${x + w * 0.1}" y="${y + h * 0.1}" width="${w * 0.34}" height="${h * 0.1}" fill="${BLUE}"/>
    ${name === "" ? "" : `<text y="${y + h * 0.4}" font-size="18.5" font-weight="600" text-anchor="middle" fill="#10151c">${name}</text>`}
    ${Array.from({ length: rows }, (_, i) => `<path d="M${x + w * 0.12} ${y + h * (first + 0.02 + i * 0.13)}H${-x - w * (i === rows - 1 ? 0.42 : 0.12)}" stroke="${FAINT}" stroke-width="3"/>`).join("")}`;
};
const button = ([who, [x, y, width, height]]) => who === ME ? "" : `<button type="button" class="room-button" data-send="${who}" style="--x: ${x}; --y: ${y}; --bw: ${width}; --bh: ${height}"><span class="visually-hidden">Send to ${who === EVERYONE ? "everyone, through the host" : PEOPLE[who]}</span></button>`;
const MARKUP = `
${layer(`
  <g class="room-cables">${CABLES.map(cable).join("")}</g><g data-parcels></g>${monitor(1, 12)}${monitor(2, 404)}${HOST}${LAPTOP}`)}
${BOXES.map(button).join("")}
${layer(`<g class="room-thing" data-thing><g data-face="message" transform="scale(1.9)">${ENVELOPE}</g><g data-face="file">${page(108, 122, FILE.what)}</g></g>`, "room-front")}`;
const CONTROLS = `
<div class="room-controls">
  <fieldset class="choices"><legend class="visually-hidden">What to send</legend>
    <label class="choice"><input class="radio" type="radio" name="room-kind" value="message" checked autocomplete="off" /><span>Message</span></label>
    <label class="choice"><input class="radio" type="radio" name="room-kind" value="file" autocomplete="off" /><span>File</span></label>
  </fieldset>
  <div class="room-answer" data-answer role="group" aria-label="Answer to the file">
    <span data-answer-who>${PEOPLE[1]}</span>
    <button type="button" class="btn btn-primary" data-accept>Accept</button>
    <button type="button" class="btn btn-ghost" data-decline>Decline</button>
  </div>
</div>`;
const lengthOf = (points) => points.reduce((sum, at, i) => sum + (i === 0 ? 0 : Math.hypot(at.x - (points[i - 1]?.x ?? 0), at.y - (points[i - 1]?.y ?? 0))), 0);
function placeAlong(points, gone) {
  let left = gone;
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1], points[i]];
    if (!from || !to) break;
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    if (left <= long) return { x: from.x + (to.x - from.x) * left / long, y: from.y + (to.y - from.y) * left / long };
    left -= long;
  }
  return points[points.length - 1] ?? { x: 0, y: 0 };
}
const pick = (from, otherwise) => from[Math.floor(Math.random() * from.length)] ?? otherwise;
const room = {
  width: 640,
  height: HEIGHT,
  label: "Illustration: three computers joined to a host. Messages and files travel between them through the host.",
  markup: MARKUP,
  controls: CONTROLS,
  run(stage) {
    const parcels = stage.find("[data-parcels]");
    const live = stage.findAll("[data-live]");
    const lamps = stage.findAll("[data-lamp]");
    const rows = SCREENS.map((_, member) => stage.findAll(`[data-row="${member}"]`));
    const senders = stage.findAll("[data-send]");
    const thing = stage.find("[data-thing]");
    const faces = stage.findAll("[data-face]");
    const radios = stage.findAll('[name="room-kind"]');
    const answer = stage.find("[data-answer]");
    const answerWho = stage.find("[data-answer-who]");
    const accept = stage.find("[data-accept]");
    const decline = stage.find("[data-decline]");
    const terminals = PEOPLE.map(() => ({
      rows: [{ text: "shell> server join 10.0.2.15:7777", tone: "typed" }],
      typing: null,
      dirty: true
    }));
    const trays = PEOPLE.map(() => null);
    let trips = [];
    let leaving = [];
    let later = [];
    const glow = LAMPS.map(() => 0);
    const say = (text) => stage.say(text.replace(/ -(?=\w)/g, " -\u2060"));
    let kind = "message";
    let quiet = 0;
    let wait = 0.6;
    let serial = 0;
    let said = 0;
    let blink = true;
    let state = "waits";
    let sentFor = 0;
    const at = { x: new Spring(HOME.x, 210, 22), y: new Spring(HOME.y, 210, 22), size: new Spring(1, 230, 17) };
    const after = (seconds, mine, run) => {
      later.push({ in: seconds, mine, run });
    };
    const print = (member, text, tone) => {
      const terminal = terminals[member];
      if (!terminal) return;
      terminal.rows.push({ text, tone });
      terminal.rows.splice(0, terminal.rows.length - 8);
      terminal.dirty = true;
    };
    const enter = (member) => {
      const terminal = terminals[member];
      const typing = terminal?.typing;
      if (!terminal || !typing) return;
      terminal.typing = null;
      print(member, `shell> ${typing.text}`, "typed");
      typing.then();
    };
    const type = (member, text, mine, then) => {
      enter(member);
      const terminal = terminals[member];
      if (terminal) terminal.typing = { text, shown: 0, mine, then };
    };
    const put = (inside) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
      el.innerHTML = inside;
      parcels.append(el);
      return el;
    };
    const go = (el, along, mine, onCable, then) => {
      trips.push({ el, along, long: lengthOf(along), mine, cable: onCable, then, gone: 0 });
    };
    const relay = (parcel, inside, mine, arrived) => {
      const up = CABLES[parcel.from] ?? [];
      const first = put(inside);
      go(first, up, mine, parcel.from, () => {
        first.remove();
        after(RELAY, mine, () => {
          for (const to of receivers(parcel.from, parcel.to)) {
            const copy = put(inside);
            go(copy, [...CABLES[to] ?? []].reverse(), mine, to, () => arrived(to, copy));
          }
        });
      });
    };
    const showAnswer = () => {
      const who = trays.findIndex((tray) => tray?.mine === true && tray.waits);
      const name = PEOPLE[who];
      answer.classList.toggle("is-shown", name !== void 0);
      if (name === void 0) {
        if (answer.contains(document.activeElement)) radios.find((radio) => radio.checked)?.focus();
        return;
      }
      const file = trays[who]?.file ?? "";
      answerWho.textContent = name;
      accept.setAttribute("aria-label", `Accept ${file} for ${name}`);
      decline.setAttribute("aria-label", `Decline ${file} for ${name}`);
    };
    const clear = (member, falls) => {
      const [tray, place] = [trays[member], TRAYS[member]];
      trays[member] = null;
      if (!tray || !place) return;
      const [el, ...others] = [...tray.els].reverse();
      others.forEach((other) => other.remove());
      const inside = CABLES[member]?.[0] ?? place;
      if (el) leaving.push({ el, at: place, to: falls ? { x: place.x, y: place.y + 60 } : { x: inside.x, y: member === ME ? 530 : place.y }, falls, age: 0 });
    };
    const reply = (member, yes, mine) => {
      const tray = trays[member];
      if (!tray?.waits) return;
      tray.waits = false;
      showAnswer();
      type(member, answerCommand(yes, tray.share), mine, () => {
        clear(member, !yes);
        print(member, answered(yes, tray.share, tray.file), yes ? "plain" : "good");
        if (mine) say(answerReport(yes, member, tray.share));
      });
    };
    const send = (parcel, mine) => {
      const to = receivers(parcel.from, parcel.to);
      if (parcel.kind === "file") {
        const share = shareId(serial += 1);
        for (const member of to) trays[member] = { file: parcel.what, share, mine, els: [], waits: false };
      }
      type(parcel.from, command(parcel), mine, () => {
        if (parcel.kind === "message") {
          let left2 = to.length;
          relay(parcel, ENVELOPE, mine, (member, el) => {
            el.remove();
            print(member, arrival(parcel), "chat");
            left2 -= 1;
            if (left2 === 0 && mine) say(report(parcel));
          });
          return;
        }
        const cut = shares(parcel.bytes);
        relay(parcel, OFFER, mine, (member, el) => {
          el.remove();
          print(member, arrival(parcel), "chat");
        });
        let left = cut.length * to.length;
        cut.forEach((part, i) => {
          const middle = ((part.from + part.to) / 2 - 0.5) * PAGE.height;
          const inside = strip(part.from, part.to, i + 1);
          after(APART * (i + 1.4), mine, () => {
            relay(parcel, `<g transform="translate(0 ${-middle})">${inside}</g>`, mine, (member, el) => {
              const place = TRAYS[member] ?? HOME;
              const tray = trays[member];
              tray?.els.push(el);
              const from = CABLES[member]?.[0] ?? place;
              go(el, [from, ...member === ME ? [{ x: place.x, y: from.y }] : [], { x: place.x, y: place.y + middle }], mine, -1, () => {
                left -= 1;
                if (left > 0) return;
                after(0.35, mine, () => whole(parcel, to, mine));
              });
            });
          });
        });
        after(APART * (cut.length + 1), mine, () => print(parcel.from, "[Server] file offer sent", "good"));
      });
    };
    const whole = (parcel, to, mine) => {
      for (const member of to) {
        const [tray, place] = [trays[member], TRAYS[member]];
        if (!tray || !place) continue;
        const sheet = put(page(PAGE.width, PAGE.height));
        sheet.setAttribute("transform", `translate(${place.x} ${place.y})`);
        tray.els.forEach((el) => el.remove());
        tray.els.splice(0, tray.els.length, sheet);
        tray.waits = true;
        if (!mine) after(between(1, 1.8) + member * 0.5, false, () => reply(member, Math.random() < 0.7, false));
      }
      if (mine) {
        showAnswer();
        say(report(parcel));
      }
    };
    const takePart = () => {
      quiet = QUIET;
      trips = trips.filter((trip) => trip.mine || trip.el.remove());
      later = later.filter((one) => one.mine);
      trays.forEach((tray, member) => {
        if (!tray || tray.mine) return;
        tray.els.forEach((el) => el.remove());
        trays[member] = null;
      });
      for (const terminal of terminals) {
        if (terminal.typing && !terminal.typing.mine) {
          terminal.typing = null;
          terminal.dirty = true;
        }
      }
    };
    const visitorSends = (to) => {
      takePart();
      const stuck = kind === "file" ? receivers(ME, to).filter((member) => trays[member]) : [];
      if (stuck.length > 0) {
        state = "waits";
        say(busy(stuck, trays[stuck[0] ?? ME]?.file ?? FILE.what, stuck.every((member) => trays[member]?.waits)));
      } else {
        state = "sent";
        sentFor = 0;
        const what = kind === "file" ? FILE : { what: TEXTS[said++ % TEXTS.length] ?? TEXTS[0], bytes: 0 };
        send({ kind, from: ME, to, ...what }, true);
      }
      stage.touched();
    };
    for (const one of senders) {
      one.addEventListener("click", () => visitorSends(Number(one.dataset["send"])));
    }
    for (const radio of radios) {
      radio.checked = radio.value === kind;
      radio.addEventListener("change", () => {
        takePart();
        kind = radio.value === "file" ? "file" : "message";
        at.size.x = 0.55;
        state = "waits";
        say(hint(kind));
        stage.touched();
      });
    }
    const answers = (yes) => () => {
      takePart();
      const who = trays.findIndex((tray) => tray?.mine === true && tray.waits);
      if (who >= 0) reply(who, yes, true);
      stage.touched();
    };
    accept.addEventListener("click", answers(true));
    decline.addEventListener("click", answers(false));
    let hand = null;
    let carried = false;
    const aim = (who) => senders.forEach((one) => one.classList.toggle("is-aimed", Number(one.dataset["send"]) === who));
    let beckon = 0;
    thing.addEventListener("click", () => {
      if (carried) return;
      takePart();
      say(hint(kind));
      senders.forEach((one) => one.classList.add("is-aimed"));
      window.clearTimeout(beckon);
      beckon = window.setTimeout(() => aim(null), 1600);
      stage.touched();
    });
    thing.addEventListener("pointerdown", (event) => {
      carried = false;
      if (event.pointerType === "touch" || event.button !== 0 || state === "sent") return;
      event.preventDefault();
      thing.setPointerCapture(event.pointerId);
      takePart();
      const from = stage.at(event);
      hand = { id: event.pointerId, x: from.x - at.x.x, y: from.y - at.y.x };
      state = "held";
      stage.el.classList.add("is-held");
      stage.touched();
    });
    thing.addEventListener("pointermove", (event) => {
      if (event.pointerId !== hand?.id) return;
      event.stopPropagation();
      const to = stage.at(event);
      if (!carried && Math.hypot(to.x - hand.x - at.x.x, to.y - hand.y - at.y.x) < 6) return;
      carried = true;
      window.clearTimeout(beckon);
      at.x.x = at.x.to = clamp(to.x - hand.x, 20, 620);
      at.y.x = at.y.to = clamp(to.y - hand.y, 20, HEIGHT - 20);
      at.x.v = at.y.v = 0;
      quiet = QUIET;
      aim(targetAt(to.x, to.y));
      if (stage.calm) drawThing();
      else stage.touched();
    });
    const release = (event) => {
      if (event.pointerId !== hand?.id) return;
      hand = null;
      state = "waits";
      stage.el.classList.remove("is-held");
      aim(null);
      const over = stage.at(event);
      const who = carried && event.type === "pointerup" ? targetAt(over.x, over.y) : null;
      if (who !== null) return visitorSends(who);
      say(hint(kind));
      stage.touched();
    };
    thing.addEventListener("pointerup", release);
    thing.addEventListener("pointercancel", release);
    say(hint(kind));
    const story = () => {
      const from = Math.floor(between(0, PEOPLE.length));
      const to = Math.random() < 0.35 ? EVERYONE : (from + 1 + Math.floor(between(0, 2))) % PEOPLE.length;
      const free = receivers(from, to).every((member) => !trays[member]);
      if (free && Math.random() < 0.4) send({ kind: "file", from, to, ...pick(FILES, FILE) }, false);
      else send({ kind: "message", from, to, what: pick(TEXTS, TEXTS[0]), bytes: 0 }, false);
      wait = between(0.8, 2.2);
    };
    const idle = () => trips.length === 0 && later.length === 0 && leaving.length === 0 && terminals.every((terminal) => !terminal.typing);
    const drawThing = () => {
      const drift = state === "waits" && !stage.calm ? 1 : 0;
      const x = at.x.x + Math.sin(stage.t * 0.8) * 3 * drift;
      const y = at.y.x + Math.sin(stage.t * 1.25) * 5 * drift;
      const lean = -4 + Math.sin(stage.t * 0.8 + 0.7) * 2.2 * drift;
      const size = Math.max(0.01, at.size.x);
      thing.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${lean.toFixed(2)}) scale(${size.toFixed(3)})`);
      thing.style.opacity = clamp(size * 3 - 0.6, 0, 1).toFixed(2);
      faces.forEach((face) => face.classList.toggle("is-off", face.dataset["face"] !== kind));
    };
    const drawTerminal = (terminal, member) => {
      const [screen, lines] = [SCREENS[member], rows[member]];
      if (!screen || !lines) return;
      const cursor = blink || terminal.typing ? "\u2588" : "";
      const now = `shell> ${terminal.typing?.text.slice(0, Math.floor(terminal.typing.shown)) ?? ""}`;
      const all = terminal.rows.map((row) => wrap(row.text, screen.columns).map((text) => ({ text, tone: row.tone })));
      const typed = wrap(now, screen.columns);
      all.push(typed.map((text, i) => ({ text: text + (i === typed.length - 1 ? cursor : ""), tone: "typed" })));
      const shown = fitting(all, screen.rows);
      lines.forEach((line, i) => {
        line.textContent = (shown[i]?.text ?? "").replace(/ /g, "\xA0");
        line.setAttribute("class", `is-${shown[i]?.tone ?? "typed"}`);
      });
      terminal.dirty = false;
    };
    return {
      lead: 5,
      step(real) {
        const dt = stage.calm ? real * HURRY : real;
        const mine = later.some((one) => one.mine) || trips.some((trip) => trip.mine) || terminals.some((one) => one.typing?.mine) || state !== "waits";
        if (mine) {
          quiet = QUIET;
          if (!stage.auto && !stage.calm) stage.touched();
        } else quiet -= dt;
        if (stage.auto && quiet <= 0 && idle() && (wait -= dt) <= 0) story();
        const due = later.filter((one) => (one.in -= dt) <= 0);
        later = later.filter((one) => one.in > 0);
        due.forEach((one) => one.run());
        terminals.forEach((terminal, member) => {
          const typing = terminal.typing;
          if (!typing) return;
          const before = Math.floor(typing.shown);
          typing.shown += TYPING * dt;
          if (Math.floor(typing.shown) !== before) terminal.dirty = true;
          if (typing.shown >= typing.text.length + 4) enter(member);
        });
        const going = trips;
        trips = [];
        for (const trip of going) {
          trip.gone += PACE * dt;
          if (trip.gone < trip.long) trips.push(trip);
          else {
            const end = trip.along[trip.along.length - 1];
            if (end) trip.el.setAttribute("transform", `translate(${end.x} ${end.y})`);
          }
        }
        for (const trip of going) if (trip.gone >= trip.long) trip.then();
        glow.forEach((value, i) => {
          glow[i] = ease(value, trips.some((trip) => trip.cable === i) ? 1 : 0, 9, dt);
        });
        leaving = leaving.filter((one) => {
          one.age += dt * 1.7;
          if (one.age >= 1) one.el.remove();
          return one.age < 1;
        });
        if (state === "sent") {
          sentFor += dt;
          at.x.to = 320;
          at.y.to = 505;
          at.size.to = sentFor > 0.12 ? 0.2 : 1;
          if (sentFor > 0.9) {
            state = "waits";
            at.x.x = at.x.to = HOME.x;
            at.y.x = at.y.to = HOME.y;
            at.x.v = at.y.v = at.size.v = 0;
            at.size.x = 0;
          }
        } else if (state === "waits") {
          at.x.to = HOME.x;
          at.y.to = HOME.y;
          at.size.to = 1;
        } else at.size.to = 0.82;
        at.x.step(real);
        at.y.step(real);
        at.size.step(real);
      },
      draw() {
        const on = stage.calm || stage.t % 1.1 < 0.62;
        const changed = on !== blink;
        blink = on;
        terminals.forEach((terminal, member) => {
          if (terminal.dirty || changed) drawTerminal(terminal, member);
        });
        for (const trip of trips) {
          const place = placeAlong(trip.along, trip.gone);
          const sway = trip.cable < 0 ? 0 : Math.sin(trip.gone * 0.045) * 3;
          trip.el.setAttribute("transform", `translate(${place.x.toFixed(2)} ${place.y.toFixed(2)}) rotate(${sway.toFixed(2)})`);
        }
        for (const one of leaving) {
          const by = one.age * one.age * (3 - 2 * one.age);
          const [x, y] = [one.at.x + (one.to.x - one.at.x) * by, one.at.y + (one.to.y - one.at.y) * by];
          one.el.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${one.falls ? (by * 24).toFixed(2) : 0})`);
          if (one.falls) one.el.style.opacity = (1 - by).toFixed(2);
        }
        glow.forEach((value, i) => {
          const strength = value.toFixed(2);
          live[i]?.style.setProperty("opacity", strength);
          lamps[i]?.style.setProperty("--glow", strength);
        });
        drawThing();
      }
    };
  }
};
export {
  room
};
