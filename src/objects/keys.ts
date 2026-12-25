/**
 * KeyQuorum as a thing you can hold: three USB keys, three locked ports, and a
 * master lock that any two of them open. The names and the 2-of-3 are the ones
 * in the project's own example, further down its page.
 *
 * Left alone, the keys drift on their cords, and now and then one or two plug
 * themselves in. As soon as a visitor takes part, only the visitor's keys count.
 */
import { createRing, opens, standing } from "./quorum.js";
import { between, clamp, ease, Spring, type ObjectKind } from "./stage.js";

const NAMES = ["Engineering", "Finance", "Security"] as const;
const COLUMN = [116, 320, 524] as const;
/** The plastic of each key. */
const PLASTIC = ["#1f5fd0", "#8a3a8f", "#0e7c78"] as const;
/** How far below its port a key waits, and how far a key's tail is below its middle. */
const OUT = 62;
const CORD_END = 670;
/** After a visitor, how long before the keys go about their own business again. */
const QUIET = 7;
/**
 * Passing over a key is not pointing at it. The pointer has to slow down there:
 * no more than NEARLY_STILL pixels in MEANT milliseconds.
 */
const MEANT = 110;
const NEARLY_STILL = 12;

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

/** Heights, from the top: the master lock, the small locks, the ports, and a key that is in. */
const MASTER = 100;
const LOCKS = 280;
const PORTS = 338;
const IN = 394;

/** From the port's top, through its small lock, to the master lock. */
const wire = (i: number): string => {
  const x = COLUMN[i] ?? 320;
  if (x === 320) return "M320 350V190";
  const side = Math.sign(320 - x);
  const end = 320 - side * 34;
  return `M${x} 350V250Q${x} 228 ${x + side * 22} 228H${end - side * 16}Q${end} 228 ${end} 212V190`;
};

const usb = (i: number): string => `
<svg class="object-part usb" data-usb viewBox="-60 -50 120 230" aria-hidden="true" focusable="false">
  <g transform="translate(5 7)" fill="#060c1a" opacity=".32"><rect x="-23" y="-40" width="46" height="46" rx="3"/><rect x="-37" y="0" width="74" height="142" rx="14"/></g>
  <rect x="-23" y="-40" width="46" height="48" rx="3" fill="url(#o-tube)"/><rect x="-23" y="-40" width="46" height="48" rx="3" fill="none" stroke="#4d5a72" stroke-width="1.2"/>
  <rect x="-14" y="-29" width="10" height="11" rx="1" fill="#1b2539"/><rect x="4" y="-29" width="10" height="11" rx="1" fill="#1b2539"/>
  <path d="M-34 14V130Q-34 144-20 144H26Q40 144 40 130V14Z" fill="#0a1222" opacity=".85"/>
  <path d="M-37 14Q-37 0-23 0H23Q37 0 37 14V126Q37 140 23 140H-23Q-37 140-37 126Z" fill="${PLASTIC[i]}"/>
  <path d="M-37 14Q-37 0-23 0H23Q37 0 37 14V126Q37 140 23 140H-23Q-37 140-37 126Z" fill="url(#o-round)"/>
  <path d="M-36 14Q-36 1-23 1H23Q36 1 36 14V126Q36 139 23 139H-23Q-36 139-36 126Z" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.4"/>
  <rect x="-37" y="12" width="74" height="9" fill="url(#o-tube)"/>
  <rect x="-24" y="34" width="48" height="58" rx="6" fill="#f7f9fc"/><text y="75" font-size="38" font-weight="700" text-anchor="middle" fill="#10151c">${i + 1}</text>
  <circle cy="106" r="6" fill="#0a1222" opacity=".55"/><circle class="usb-light" cy="106" r="4.4"/>
  <circle cy="127" r="7" fill="#0a1222" opacity=".7"/><circle cy="127" r="7" fill="none" stroke="url(#o-steel)" stroke-width="3"/>
</svg>`;

const MARKUP = `
<svg class="object-layer keys-back" viewBox="0 0 640 640" aria-hidden="true" focusable="false">
  ${NAMES.map((_, i) => `<path class="wire" d="${wire(i)}"/><path class="wire-core" d="${wire(i)}"/><path class="wire-live" data-wire pathLength="1" d="${wire(i)}"/>`).join("")}
  <g data-master transform="translate(320 ${MASTER})">${padlock(136, 98, 17)}
    <text class="lock-text" y="44" font-size="22" font-weight="700" text-anchor="middle">Master</text><text class="lock-text" y="72" font-size="19" font-weight="500" text-anchor="middle">any 2 of 3</text></g>
  ${NAMES.map((_, i) => `
  <g transform="translate(${COLUMN[i]} 0)">
    <g data-lock transform="translate(0 ${LOCKS})">${padlock(46, 36, 7)}<circle cy="16" r="4.5" fill="#0a1222"/><path d="M-2 17H2L3 27H-3Z" fill="#0a1222"/></g>
  </g>`).join("")}
  ${NAMES.map((_, i) => `<path class="cord-edge" data-cord="${i}"/><path class="cord" data-cord="${i}" stroke="${PLASTIC[i]}"/>`).join("")}
</svg>
${NAMES.map((_, i) => usb(i)).join("")}
<svg class="object-layer" viewBox="0 0 640 640" aria-hidden="true" focusable="false">${NAMES.map((name, i) => `
  <g transform="translate(${COLUMN[i]} ${PORTS})">
    <rect x="-79" y="5" width="168" height="52" rx="9" fill="#0a1222" opacity=".45"/>
    <rect x="-84" width="168" height="52" rx="9" fill="url(#o-steel)"/><rect x="-84" width="168" height="52" rx="9" fill="none" stroke="url(#o-edge)" stroke-width="2"/>
    <text y="31" font-size="22" font-weight="600" text-anchor="middle" fill="#10151c">${name}</text>
    <path d="M-31 52V46Q-31 41-26 41H26Q31 41 31 46V52Z" fill="#0a1222"/>
  </g>`).join("")}</svg>
${NAMES.map((name, i) => `<button type="button" class="usb-button" data-key aria-pressed="false" style="--x: ${COLUMN[i]}"><span class="visually-hidden">${name}’s USB key</span></button>`).join("")}`;

export const keys: ObjectKind = {
  width: 640,
  height: 640,
  label: "Three USB keys and a master lock that any two of them open.",
  markup: MARKUP,
  run(stage) {
    const ring = createRing(NAMES.length);
    const buttons = stage.findAll<HTMLButtonElement>("[data-key]");
    const sticks = stage.findAll<SVGElement>("[data-usb]");
    const lights = stage.findAll<SVGElement>(".usb-light");
    const wires = stage.findAll<SVGPathElement>("[data-wire]");
    const cords = NAMES.map((_, i) => stage.findAll<SVGPathElement>(`[data-cord="${i}"]`));
    const lockAt = (el: SVGElement) => ({
      shackle: el.querySelector<SVGElement>("[data-shackle]"),
      body: el.querySelector<SVGElement>(".lock-open"),
    });
    const small = stage.findAll<SVGElement>("[data-lock]").map(lockAt);
    const master = lockAt(stage.find<SVGElement>("[data-master]"));

    /** 0 waiting below its port, 1 plugged in. */
    const plug = NAMES.map(() => new Spring(0, 190, 21));
    const unlocked = NAMES.map(() => new Spring(0, 260, 17));
    /** How far along its wire each key's signal has come, 0 to 1. */
    const signal = NAMES.map(() => 0);
    const open = new Spring(0, 170, 13);
    const mixed = NAMES.map(() => between(0, 20));

    let quiet = 0;
    let wait = 1.4;
    let byItself: boolean[] = [false, false, false];

    const report = (): void => {
      const there = ring.in;
      buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(there[i] === true)));
      stage.say(standing(NAMES, there));
    };
    const takePart = (): void => {
      quiet = QUIET;
      byItself = [false, false, false];
      report();
      stage.touched();
    };
    let meant = 0;
    let rested = { x: 0, y: 0 };
    buttons.forEach((button, i) => {
      const wonder = (event: PointerEvent): void => {
        rested = { x: event.clientX, y: event.clientY };
        window.clearTimeout(meant);
        meant = window.setTimeout(() => {
          ring.point(i);
          takePart();
        }, MEANT);
      };
      button.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") wonder(event);
      });
      button.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "mouse" || ring.in[i]) return;
        if (Math.hypot(event.clientX - rested.x, event.clientY - rested.y) > NEARLY_STILL) wonder(event);
      });
      button.addEventListener("pointerleave", () => window.clearTimeout(meant));
      button.addEventListener("click", () => {
        ring.press(i);
        takePart();
      });
    });
    const edge = stage.el.parentElement ?? stage.el;
    edge.addEventListener("pointerleave", (event) => {
      if ((event as PointerEvent).pointerType !== "mouse") return;
      ring.leave();
      // With nothing moving there is no clock to wait for.
      if (!stage.auto) window.setTimeout(() => {
        if (!stage.auto && ring.pass(60)) takePart();
      }, 3000);
    });
    edge.addEventListener("pointerenter", () => {
      quiet = QUIET;
    });
    report();

    const lift = (lock: { shackle: SVGElement | null; body: SVGElement | null }, by: number, width: number, height: number): void => {
      lock.shackle?.setAttribute("transform", `translate(0 ${(-height * by).toFixed(2)}) rotate(${(-15 * clamp(by, 0, 1.3)).toFixed(2)} ${-width * SHACKLE} 0)`);
      if (lock.body) lock.body.style.opacity = clamp(by, 0, 1).toFixed(2);
    };

    return {
      lead: 2,
      step(dt) {
        if (stage.auto && ring.pass(dt)) report();
        const there = ring.in;
        const visited = there.some(Boolean) || buttons.includes(document.activeElement as HTMLButtonElement);
        if (visited) quiet = QUIET;
        else quiet -= dt;

        if (!stage.auto) byItself = [false, false, false];
        else if (quiet <= 0 && (wait -= dt) <= 0) {
          // One goes in, then usually another, and then they come out.
          const count = byItself.filter(Boolean).length;
          if (count === 0 || (count === 1 && Math.random() < 0.8)) {
            const free = [0, 1, 2].filter((i) => !byItself[i]);
            byItself[free[Math.floor(Math.random() * free.length)] ?? 0] = true;
            wait = count === 0 ? between(1.1, 1.7) : between(3.2, 4.4);
          } else {
            byItself = [false, false, false];
            wait = between(2, 3.4);
          }
        }

        let arrived: boolean[] = [];
        plug.forEach((one, i) => {
          one.to = there[i] || byItself[i] ? 1 : 0;
          one.step(dt);
          const lock = unlocked[i];
          if (lock) {
            lock.to = one.x > 0.94 ? 1 : 0;
            lock.step(dt);
          }
          const live = (lock?.x ?? 0) > 0.6 ? 1 : 0;
          signal[i] = live ? Math.min(1, (signal[i] ?? 0) + dt * 2.6) : ease(signal[i] ?? 0, 0, 9, dt);
          arrived[i] = live === 1 && signal[i] === 1;
        });
        open.to = opens(arrived) ? 1 : 0;
        open.step(dt);
      },
      draw() {
        const unit = stage.el.clientWidth / 640;
        plug.forEach((one, i) => {
          const phase = stage.t + (mixed[i] ?? 0);
          const loose = stage.calm ? 0 : clamp(1 - one.x, 0, 1);
          const x = (COLUMN[i] ?? 0) + Math.sin(phase * 0.9) * 7 * loose;
          const y = IN + OUT * (1 - one.x) + Math.sin(phase * 1.35) * 5 * loose;
          const lean = Math.sin(phase * 0.9 + 0.8) * 3.4 * loose;
          const stick = sticks[i];
          if (stick) stick.style.transform = `translate(${(x * unit).toFixed(2)}px, ${(y * unit).toFixed(2)}px) rotate(${lean.toFixed(2)}deg)`;
          // The cord runs from the ring at the key's tail to under the edge.
          const [tailX, tailY] = [x - Math.sin((lean * Math.PI) / 180) * 132, y + 132];
          const slack = Math.sin(phase * 0.7) * 10 * (stage.calm ? 0 : 1) + (i - 1) * 16 + 24 * (one.x > 0.5 ? 1 : 0.7);
          const path = `M${tailX.toFixed(1)} ${tailY.toFixed(1)}C${(tailX - slack).toFixed(1)} ${(tailY + 30).toFixed(1)} ${(tailX + slack * 1.4).toFixed(1)} ${(tailY + 52).toFixed(1)} ${(COLUMN[i] ?? 0) + 14} ${CORD_END}`;
          cords[i]?.forEach((cord) => cord.setAttribute("d", path));
          lights[i]?.classList.toggle("is-on", one.x > 0.94);
          lift(small[i] ?? { shackle: null, body: null }, unlocked[i]?.x ?? 0, 46, 6);
          const at = signal[i] ?? 0;
          wires[i]?.setAttribute("stroke-dasharray", `${at.toFixed(3)} 2`);
          wires[i]?.classList.toggle("is-on", at > 0.01);
        });
        lift(master, open.x, 136, 16);
      },
    };
  },
};
