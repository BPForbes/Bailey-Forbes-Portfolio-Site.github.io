/**
 * KeyQuorum as a thing you can hold: nine people with a USB key each, three
 * departments, and a master lock. Two people open their department, and two
 * departments open the master lock. The departments and the 2-of-3 are the ones
 * in the project's own example, further down its page.
 *
 * A key can be dragged into any port. In another department its light turns red,
 * the lock there rattles and stays shut, and the port pushes the key out again.
 *
 * Left alone, the keys drift on their cords, and now and then a few people plug
 * theirs in, or somebody tries the wrong department. As soon as a visitor takes part, only the visitor's keys count.
 */
import { createRing, departmentOf, DEPARTMENTS, LINGER, openDepartments, opens, refusal, standing } from "./quorum.js";
import { between, clamp, ease, Spring, type ObjectKind } from "./stage.js";

const PEOPLE = DEPARTMENTS.flatMap((department, home) => department.people.map((name) => ({ name, home })));
const PER = 3;
/** Where the departments stand, and how far apart their people are. */
const COLUMN = [108, 320, 532] as const;
const GAP = 64;
const placeOf = (key: number): number => (COLUMN[Math.floor(key / PER)] ?? 0) + ((key % PER) - 1) * GAP;
/** The plastic of each department's keys. */
const PLASTIC = ["#1f5fd0", "#8a3a8f", "#0e7c78"] as const;
/** Heights, from the top: the master lock, the departments' locks, their ports, and a key that is in. */
const HEIGHT = 620;
const MASTER = 98;
const LOCKS = 252;
const PORTS = 306;
const IN = 374;
/** How far below its port a key waits, how big a key is drawn, and where its cord begins. */
const OUT = 50;
const SCALE = 0.72;
const TAIL = 163 * SCALE;
/** After a visitor, how long before the keys go about their own business again. */
const QUIET = 7;
/**
 * Passing over a key is not pointing at it. The pointer has to slow down there:
 * no more than NEARLY_STILL pixels in MEANT milliseconds.
 */
const MEANT = 110;
const NEARLY_STILL = 12;
/** A pointer that goes further than this with a key, in units, drags it. */
const DRAGGED = 9;
/** How long a port of another department puts up with a key, in seconds. */
const STAY = 3.4;
/** How far a key hangs lower while somebody else's is in its port. */
const ASIDE = 112;
/** Half the width of a lock's bar, as a part of the lock's width. */
const SHACKLE = 0.27;

const padlock = (width: number, height: number, thick: number): string => {
  // One leg is longer than the other, and stays in the body when the lock is open.
  const [w, r] = [width / 2, width * SHACKLE];
  const shackle = `M${-r} ${height * 0.6}V${-height * 0.28}A${r} ${r} 0 0 1 ${r} ${-height * 0.28}V6`;
  const body = `<rect x="${-w}" y="0" width="${width}" height="${height}" rx="${width * 0.11}"`;
  return `
    <g data-shackle><path d="${shackle}" fill="none" stroke="#3b475d" stroke-width="${thick + 2.5}"/><path d="${shackle}" fill="none" stroke="#c9d2df" stroke-width="${thick}"/><path d="${shackle}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="${thick * 0.24}" transform="translate(${-thick * 0.2} ${-thick * 0.14})"/></g>
    <g transform="translate(${thick * 0.32} ${thick * 0.45})">${body} fill="#0e1729"/></g>
    ${body} fill="url(#o-dark)"/>${body} class="lock-open" fill="#17784a"/>${body} fill="url(#o-round)" opacity=".55"/>
    ${body} fill="none" stroke="url(#o-edge)" stroke-width="${thick * 0.16}"/>`;
};

/** From a department, through its lock, to the master lock. */
const wire = (department: number): string => {
  const x = COLUMN[department] ?? 320;
  if (x === 320) return "M320 320V170";
  const side = Math.sign(320 - x);
  const end = 320 - side * 34;
  return `M${x} 320V222Q${x} 200 ${x + side * 22} 200H${end - side * 16}Q${end} 200 ${end} 184V170`;
};

const BODY = "M-37 14Q-37 0-23 0H23Q37 0 37 14V162Q37 176 23 176H-23Q-37 176-37 162Z";
const usb = (key: number): string => `
<svg class="object-part usb" data-usb viewBox="-60 -50 120 250" aria-hidden="true" focusable="false">
  <g transform="translate(5 7)" fill="#060c1a" opacity=".32"><rect x="-23" y="-40" width="46" height="46" rx="3"/><path d="${BODY}"/></g>
  <rect x="-23" y="-40" width="46" height="48" rx="3" fill="url(#o-tube)"/><rect x="-23" y="-40" width="46" height="48" rx="3" fill="none" stroke="#4d5a72" stroke-width="1.2"/>
  <rect x="-14" y="-29" width="10" height="11" rx="1" fill="#1b2539"/><rect x="4" y="-29" width="10" height="11" rx="1" fill="#1b2539"/>
  <path d="${BODY}" fill="#0a1222" opacity=".85" transform="translate(3 4)"/>
  <path d="${BODY}" fill="${PLASTIC[PEOPLE[key]?.home ?? 0]}"/><path d="${BODY}" fill="url(#o-round)"/>
  <path d="${BODY}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.4"/>
  <rect x="-37" y="9" width="74" height="7" fill="url(#o-tube)"/>
  <rect x="-20" y="23" width="40" height="124" rx="6" fill="#f7f9fc"/><text transform="translate(9.5 85) rotate(-90)" font-size="24" font-weight="600" text-anchor="middle" fill="#10151c">${PEOPLE[key]?.name}</text>
  <circle cx="-18" cy="162" r="6" fill="#0a1222" opacity=".55"/><circle class="usb-light" cx="-18" cy="162" r="4.6"/>
  <circle cy="163" r="7" fill="#0a1222" opacity=".7"/><circle cy="163" r="7" fill="none" stroke="url(#o-steel)" stroke-width="3"/>
</svg>`;

const layer = (inside: string): string =>
  `<svg class="object-layer" viewBox="0 0 640 ${HEIGHT}" aria-hidden="true" focusable="false">${inside}</svg>`;

const MARKUP = `
${layer(`
  ${DEPARTMENTS.map((_, i) => `<path class="wire" d="${wire(i)}"/><path class="wire-core" d="${wire(i)}"/><path class="wire-live" data-wire pathLength="1" d="${wire(i)}"/>`).join("")}
  <g data-master transform="translate(320 ${MASTER})">${padlock(128, 90, 16)}
    <text class="lock-text" y="41" font-size="22" font-weight="700" text-anchor="middle">Master</text><text class="lock-text" y="67" font-size="19" font-weight="500" text-anchor="middle">any 2 of 3</text></g>
  ${DEPARTMENTS.map((_, i) => `<g data-lock transform="translate(${COLUMN[i]} ${LOCKS})">${padlock(46, 36, 7)}<circle cy="16" r="4.5" fill="#0a1222"/><path d="M-2 17H2L3 27H-3Z" fill="#0a1222"/></g>`).join("")}
  ${PEOPLE.map((person, key) => `<path class="cord-edge" data-cord="${key}"/><path class="cord" data-cord="${key}" stroke="${PLASTIC[person.home]}"/>`).join("")}`)}
${PEOPLE.map((_, key) => usb(key)).join("")}
${layer(DEPARTMENTS.map((department, i) => `
  <g transform="translate(${COLUMN[i]} ${PORTS})">
    <rect x="-95" y="5" width="200" height="60" rx="10" fill="#0a1222" opacity=".45"/>
    <rect x="-100" width="200" height="60" rx="10" fill="url(#o-steel)"/><rect x="-100" width="200" height="60" rx="10" fill="none" stroke="url(#o-edge)" stroke-width="2"/>
    <text y="25" font-size="23" font-weight="600" text-anchor="middle" fill="#10151c">${department.name}</text>
    ${department.people.map((_, person) => `<g transform="translate(${(person - 1) * GAP} 0)"><circle cy="40" r="6.2" fill="#0a1222" opacity=".6"/><circle class="usb-light" data-lamp cy="40" r="4.4"/><g class="lamp-no" data-no><circle cy="40" r="9.5"/><path d="M-4 36L4 44M4 36L-4 44"/></g><path d="M-22 60V56Q-22 51-17 51H17Q22 51 22 56V60Z" fill="#0a1222"/></g>`).join("")}
  </g>`).join(""))}
${PEOPLE.map((person, key) => `<button type="button" class="usb-button" data-key aria-pressed="false" style="--x: ${placeOf(key)}"><span class="visually-hidden">${person.name}’s USB key, ${DEPARTMENTS[person.home]?.name}</span></button>`).join("")}`;

interface Lock {
  readonly shackle: SVGElement | null;
  readonly body: SVGElement | null;
}

export const keys: ObjectKind = {
  width: 640,
  height: HEIGHT,
  label: "Nine USB keys in three departments. Two people open a department, and two departments open the master lock. The left and right arrows try a key in another department.",
  controls: `<button type="button" class="btn btn-ghost" data-astray>Try the wrong department</button>`,
  markup: MARKUP,
  run(stage) {
    const ring = createRing(PEOPLE.length);
    const buttons = stage.findAll<HTMLButtonElement>("[data-key]");
    const sticks = stage.findAll<SVGElement>("[data-usb]");
    const lights = stage.findAll<SVGElement>("[data-usb] .usb-light");
    const lamps = stage.findAll<SVGElement>("[data-lamp]");
    const crosses = stage.findAll<SVGElement>("[data-no]");
    const locks = stage.findAll<SVGElement>("[data-lock]");
    const wires = stage.findAll<SVGPathElement>("[data-wire]");
    const cords = PEOPLE.map((_, key) => stage.findAll<SVGPathElement>(`[data-cord="${key}"]`));
    const lockAt = (el: SVGElement): Lock => ({
      shackle: el.querySelector<SVGElement>("[data-shackle]"),
      body: el.querySelector<SVGElement>(".lock-open"),
    });
    const small = stage.findAll<SVGElement>("[data-lock]").map(lockAt);
    const master = lockAt(stage.find<SVGElement>("[data-master]"));

    /** How far a key is from its place, because it is being dragged or is in another department. */
    const aside = PEOPLE.map(() => ({ x: new Spring(0, 170, 22), y: new Spring(0, 170, 22) }));
    /** The key in a visitor's hand, and where they want it. */
    let hand: { key: number; x: number; y: number; from: { x: number; y: number }; moved: boolean; near: boolean } | null = null;
    let justDragged = false;
    /** How much each department's lock still rattles. */
    const rattle = DEPARTMENTS.map(() => 0);
    /** 0 waiting below its port, 1 plugged in. */
    const plug = PEOPLE.map(() => new Spring(0, 190, 21));
    const unlocked = DEPARTMENTS.map(() => new Spring(0, 260, 17));
    /** How far along its wire each department's signal has come, 0 to 1. */
    const signal = DEPARTMENTS.map(() => 0);
    const open = new Spring(0, 170, 13);
    const mixed = PEOPLE.map(() => between(0, 20));

    let quiet = 0;
    let wait = 1.2;
    const nobody = (): boolean[] => PEOPLE.map(() => false);
    let byItself = nobody();
    /** Whose turn it is to plug in, when the keys are left alone. */
    let turns: number[] = [];
    /** A key that is in the wrong department by itself, and the port it is in. */
    let stray: { key: number; port: number } | null = null;
    let rounds = 0;
    const portOf = (key: number): number | null => ring.guests[key] ?? (stray?.key === key ? stray.port : null);
    const guestIn = (port: number): number => PEOPLE.findIndex((_, key) => portOf(key) === port);
    /** Whether a key is all the way in a port, its own or another. */
    const seated = (key: number): boolean => {
      const port = portOf(key);
      const off = port === null ? 0 : placeOf(port) - placeOf(key);
      return (plug[key]?.x ?? 0) > 0.94 && Math.abs((aside[key]?.x.x ?? 0) - off) < 1.5;
    };

    const report = (): void => {
      const there = ring.in;
      buttons.forEach((button, key) => button.setAttribute("aria-pressed", String(there[key] === true)));
      stage.say(standing(there));
    };
    const takePart = (): void => {
      quiet = QUIET;
      byItself = nobody();
      turns = [];
      stray = null;
      report();
      stage.touched();
    };

    const visits = PEOPLE.map(() => 0);
    /** A visitor puts a key in a department, the right one or not. */
    const put = (key: number, department: number, near: number): void => {
      const how = ring.put(key, department, near);
      takePart();
      if (how === "right") return;
      stage.say(how === "wrong" ? refusal(key, department) : `${DEPARTMENTS[department]?.name} has no free port.`);
      if (how === "full") return;
      window.clearTimeout(visits[key]);
      visits[key] = window.setTimeout(() => {
        if (ring.guests[key] === null || hand?.key === key) return;
        ring.take(key);
        quiet = QUIET;
        stage.touched();
      }, STAY * 1000);
    };
    /** Any key that is out, in any department but its own. */
    const astray = (): { key: number; port: number } | null => {
      const there = ring.in;
      const key = Math.floor(Math.random() * PEOPLE.length);
      for (let i = 0; i < PEOPLE.length; i++) {
        const one = (key + i) % PEOPLE.length;
        if (there[one] || byItself[one] || portOf(one) !== null) continue;
        for (const by of Math.random() < 0.5 ? [1, 2] : [2, 1]) {
          const department = (departmentOf(one) + by) % DEPARTMENTS.length;
          const port = [0, 1, 2].map((person) => department * PER + person).find((at) => !there[at] && !byItself[at] && guestIn(at) < 0);
          if (port !== undefined) return { key: one, port };
        }
      }
      return null;
    };
    stage.find<HTMLButtonElement>("[data-astray]").addEventListener("click", () => {
      const next = astray();
      if (next) put(next.key, departmentOf(next.port), next.port);
    });

    let meant = 0;
    let rested = { x: 0, y: 0 };
    buttons.forEach((button, key) => {
      const wonder = (event: PointerEvent): void => {
        rested = { x: event.clientX, y: event.clientY };
        window.clearTimeout(meant);
        meant = window.setTimeout(() => {
          if (hand || guestIn(key) >= 0 || portOf(key) !== null) return;
          ring.point(key);
          takePart();
        }, MEANT);
      };
      button.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") wonder(event);
      });
      button.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "mouse" || ring.in[key]) return;
        if (Math.hypot(event.clientX - rested.x, event.clientY - rested.y) > NEARLY_STILL) wonder(event);
      });
      button.addEventListener("pointerleave", () => window.clearTimeout(meant));
      button.addEventListener("click", (event) => {
        // The end of a drag is not a press.
        if (justDragged && event.detail !== 0) return;
        ring.press(key);
        takePart();
      });
      stage.hold({
        grip: button,
        button,
        down(at) {
          justDragged = false;
          if (hand) return;
          // What hangs here may be somebody else's key.
          const guest = guestIn(key);
          const held = guest < 0 ? key : guest;
          hand = { key: held, x: 0, y: 0, from: at, moved: false, near: false };
        },
        move(at, finger) {
          if (!hand) return;
          const [x, y] = [at.x - hand.from.x, at.y - hand.from.y];
          if (!hand.moved) {
            // A finger that goes up or down is scrolling the page.
            if (Math.hypot(x, y) < DRAGGED || (finger && Math.abs(y) > Math.abs(x))) return;
            window.clearTimeout(meant);
            // It is taken from where it is now.
            const [off, out] = [aside[hand.key], plug[hand.key]];
            hand.from = {
              x: at.x - (placeOf(hand.key) + (off?.x.x ?? 0)),
              y: at.y - (IN + OUT * (1 - (out?.x ?? 0)) + (off?.y.x ?? 0)),
            };
            hand.moved = true;
            ring.take(hand.key);
            takePart();
          }
          hand.x = clamp(at.x - hand.from.x, 30, 610);
          hand.y = clamp(at.y - hand.from.y, 60, 500);
          // Anywhere around the ports will do. Elsewhere, it goes home.
          const up = at.y - hand.from.y;
          hand.near = at.x > 0 && at.x < 640 && up > PORTS - 60 && up < IN + OUT + 26;
        },
        up(lost) {
          const dropped = hand;
          hand = null;
          if (!dropped?.moved) return;
          justDragged = true;
          const department = COLUMN.findIndex((x) => Math.abs(x - dropped.x) < 104);
          const near = PEOPLE.map((_, port) => port).filter((port) => departmentOf(port) === department)
            .sort((a, b) => Math.abs(placeOf(a) - dropped.x) - Math.abs(placeOf(b) - dropped.x))[0];
          if (lost || near === undefined || !dropped.near) takePart();
          else put(dropped.key, department, near);
        },
        press() {},
        nudge(x, y) {
          if (y !== 0) {
            if (y < 0) put(key, departmentOf(key), key);
            else {
              ring.take(key);
              takePart();
            }
            return;
          }
          const department = departmentOf(portOf(key) ?? key) + x;
          if (department >= 0 && department < DEPARTMENTS.length) put(key, department, department * PER + (key % PER));
        },
      });
    });
    const edge = stage.el.parentElement ?? stage.el;
    edge.addEventListener("pointerleave", (event) => {
      if ((event as PointerEvent).pointerType !== "mouse") return;
      ring.leave();
      // With nothing moving there is no clock to wait for.
      if (!stage.auto) window.setTimeout(() => {
        if (!stage.auto && ring.pass(60)) takePart();
      }, LINGER * 1000);
    });
    edge.addEventListener("pointerenter", () => {
      quiet = QUIET;
    });
    report();

    const lift = (lock: Lock | undefined, by: number, width: number, height: number): void => {
      lock?.shackle?.setAttribute(
        "transform",
        `translate(0 ${(-height * by).toFixed(2)}) rotate(${(-15 * clamp(by, 0, 1.3)).toFixed(2)} ${-width * SHACKLE} 0)`,
      );
      if (lock?.body) lock.body.style.opacity = clamp(by, 0, 1).toFixed(2);
    };

    /** Two people in one department, then two in another. */
    const plan = (): number[] => {
      const mix = (): number[] => [0, 1, 2].sort(() => Math.random() - 0.5);
      return mix()
        .slice(0, 2)
        .flatMap((department) => mix().slice(0, 2).map((person) => department * PER + person));
    };

    return {
      lead: 2,
      step(dt) {
        if (stage.auto && ring.pass(dt)) report();
        const there = ring.in;
        const visited = there.some(Boolean) || hand !== null || ring.guests.some((port) => port !== null) || buttons.includes(document.activeElement as HTMLButtonElement);
        if (visited) quiet = QUIET;
        else quiet -= dt;

        if (!stage.auto) {
          byItself = nobody();
          stray = null;
        }
        else if (quiet <= 0 && (wait -= dt) <= 0) {
          const next = turns.shift();
          if (stray) {
            stray = null;
            wait = between(1.2, 2);
          } else if (next !== undefined) {
            byItself[next] = true;
            wait = turns.length === 0 ? between(4, 5.5) : turns.length === 2 ? between(1.4, 2.2) : between(0.5, 1);
          } else {
            const pause = byItself.some(Boolean);
            byItself = nobody();
            // Every other time, somebody tries the wrong department first.
            if (pause && ++rounds % 2 === 1) {
              stray = astray();
              wait = STAY;
            } else {
              turns = plan();
              wait = pause ? between(1.8, 3) : 0.1;
            }
          }
        }

        plug.forEach((one, key) => {
          const off = aside[key];
          if (!off) return;
          if (hand?.moved && hand.key === key) {
            // In the hand it is exactly where the hand is.
            one.to = 0;
            one.step(dt);
            off.x.to = off.x.x = hand.x - placeOf(key);
            off.y.to = off.y.x = hand.y - IN - OUT * (1 - one.x);
            off.x.v = off.y.v = 0;
            return;
          }
          const port = portOf(key);
          const before = seated(key);
          const across = port === null ? 0 : placeOf(port) - placeOf(key);
          // Out before it goes sideways, and under the port before it goes in.
          if (Math.abs(off.x.x - across) < 3 || one.x < 0.15) off.x.to = across;
          off.y.to = guestIn(key) >= 0 && !there[key] ? ASIDE : 0;
          const under = Math.abs(off.x.x - across) < 3 && off.y.x < 60;
          one.to = under && (port !== null || there[key] || byItself[key]) ? 1 : 0;
          off.x.step(dt);
          off.y.step(dt);
          one.step(dt);
          if (port !== null && !before && seated(key)) rattle[departmentOf(port)] = 1;
        });
        rattle.forEach((much, i) => {
          rattle[i] = Math.max(0, much - dt * 1.6);
        });
        const departments = openDepartments(PEOPLE.map((_, key) => portOf(key) === null && seated(key)));
        const arrived = unlocked.map((lock, i) => {
          lock.to = departments[i] ? 1 : 0;
          lock.step(dt);
          const live = lock.x > 0.6;
          const at = live ? Math.min(1, (signal[i] ?? 0) + dt * 2.6) : ease(signal[i] ?? 0, 0, 9, dt);
          signal[i] = at;
          return live && at === 1;
        });
        open.to = opens(arrived) ? 1 : 0;
        open.step(dt);
      },
      draw() {
        const unit = stage.el.clientWidth / 640;
        plug.forEach((one, key) => {
          const phase = stage.t + (mixed[key] ?? 0);
          const loose = stage.calm ? 0 : clamp(1 - one.x, 0, 1);
          const home = placeOf(key);
          const off = aside[key];
          const held = hand?.moved === true && hand.key === key;
          const sway = held ? 0 : loose;
          const x = home + (off?.x.x ?? 0) + Math.sin(phase * 0.9) * 2.6 * sway;
          const y = IN + OUT * (1 - one.x) + (off?.y.x ?? 0) + Math.sin(phase * 1.35) * 6 * sway;
          const lean = Math.sin(phase * 0.9 + 0.8) * 2.2 * loose;
          const stick = sticks[key];
          // In a hand it is in front of everything. In a port it goes behind the edge.
          if (stick) stick.style.zIndex = held ? "2" : "";
          if (stick) stick.style.transform = `translate(${(x * unit).toFixed(2)}px, ${(y * unit).toFixed(2)}px) rotate(${lean.toFixed(2)}deg) scale(${SCALE})`;
          // The cord runs from the ring at the key's tail to under the edge.
          const [tailX, tailY] = [x - Math.sin((lean * Math.PI) / 180) * TAIL, y + TAIL];
          const slack = (stage.calm ? 0 : Math.sin(phase * 0.7) * 7) + ((key % PER) - 1) * 5 + 12;
          const drop = Math.max(20, HEIGHT + 20 - tailY);
          const path = `M${tailX.toFixed(1)} ${tailY.toFixed(1)}C${(tailX - slack).toFixed(1)} ${(tailY + drop * 0.3).toFixed(1)} ${(tailX + slack).toFixed(1)} ${(tailY + drop * 0.6).toFixed(1)} ${home + 6} ${HEIGHT + 20}`;
          cords[key]?.forEach((cord) => cord.setAttribute("d", path));
          const [port, there] = [portOf(key), !held && seated(key)];
          lights[key]?.classList.toggle("is-on", there && port === null);
          lights[key]?.classList.toggle("is-wrong", there && port !== null);
          lamps[key]?.classList.toggle("is-on", there && port === null);
          const guest = guestIn(key);
          crosses[key]?.classList.toggle("is-shown", guest >= 0 && seated(guest));
        });
        locks.forEach((lock, i) => {
          const much = stage.calm ? 0 : (rattle[i] ?? 0);
          lock.setAttribute("transform", `translate(${((COLUMN[i] ?? 0) + Math.sin(much * 46) * 5 * much).toFixed(2)} ${LOCKS})`);
        });
        signal.forEach((at, i) => {
          lift(small[i], unlocked[i]?.x ?? 0, 46, 6);
          wires[i]?.setAttribute("stroke-dasharray", `${at.toFixed(3)} 2`);
          wires[i]?.classList.toggle("is-on", at > 0.01);
        });
        lift(master, open.x, 128, 11);
      },
    };
  },
};
