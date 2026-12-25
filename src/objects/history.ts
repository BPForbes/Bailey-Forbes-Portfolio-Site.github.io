/**
 * A tracked file as a thing you can hold: two people's sheets of the same small
 * file, and a tray below them where its revisions hang on cables. Changing a
 * line checks in a revision. Changes on both sheets fork the history, and a
 * merge joins it again. The rules are KeyQuorum's own (history-rules.ts).
 *
 * A disc is a revision. The small blue seal on it is a signature, and it turns
 * green when it is trusted. Left alone, the two people and the file's owner go
 * about their work. As soon as a visitor takes part, only the visitor does.
 */
import { createHistory, LINES, OWNER, PEOPLE, type Revision, type Side } from "./history-rules.js";
import { between, clamp, ease, Spring, type ObjectKind } from "./stage.js";

const WIDTH = 640;
const HEIGHT = 656;
/** The sheets: where each begins, how wide it is, and where its lines are. */
const SHEETS = [18, 332] as const;
const SHEET = 290;
const FIRST = 92;
const LINE = 56;
const FOOT = 392;
const ACROSS = SHEETS[1] - SHEETS[0];
/** The tray: the height of each person's row, and of the owner's between them. */
const ROWS = [456, 576, 516] as const;
const WELL = [132, 420, 482, 196] as const;
/** The first disc, the step to the next one, and as far as the newest may go. */
const START = 188;
const STEP = 92;
const NEWEST = 460;
const DISC = 30;
/** After a visitor, how long before the file's people go on by themselves. */
const QUIET = 7;
/** While a pointer moves here, somebody is about to press something. */
const AIMING = 3;
/** Columns further back than this have left the tray. */
const SEEN = 7;
const HELLO = "Press a line on either sheet to change it. A blue seal is a signature. A green disc is trusted.";

const PAPER = `M0 6Q0 0 6 0H${SHEET - 6}Q${SHEET} 0 ${SHEET} 6V${FOOT - 52}L${SHEET - 26} ${FOOT - 26}H6Q0 ${FOOT - 26} 0 ${FOOT - 32}Z`;
const CURL = `M${SHEET} ${FOOT - 52}L${SHEET - 26} ${FOOT - 26}Q${SHEET - 21} ${FOOT - 38} ${SHEET - 25} ${FOOT - 51}Q${SHEET - 12} ${FOOT - 47} ${SHEET} ${FOOT - 52}Z`;

const layer = (inside: string, more = ""): string =>
  `<svg class="object-layer${more}" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true" focusable="false">${inside}</svg>`;

const sheet = (side: Side): string => layer(`
  <g transform="translate(${SHEETS[side]} 26)">
    <path d="${PAPER}" fill="#0a1222" opacity=".1" transform="translate(12 14)"/><path d="${PAPER}" fill="#0a1222" opacity=".16" transform="translate(8 10)"/>
    <path d="${PAPER}" fill="#8f9db3" transform="translate(6 7.5)"/><path d="${PAPER}" fill="#dfe5ee" transform="translate(5 6)"/>
    <path d="${PAPER}" fill="#8f9db3" transform="translate(3.4 4.2)"/><path d="${PAPER}" fill="#e9eef5" transform="translate(2.4 3)"/>
    <path d="${PAPER}" fill="#93a0b5" transform="translate(.9 1.3)"/><path d="${PAPER}" fill="url(#history-paper)"/>
    <path d="M1 6Q1 1 6 1H${SHEET - 8}" fill="none" stroke="#fff" stroke-width="2"/>
    <path d="${CURL}" fill="#0a1222" opacity=".22" transform="translate(-4 -3)"/><path d="${CURL}" fill="url(#history-curl)"/>
    <text x="18" y="52" font-size="26" font-weight="700" fill="#10151c">${PEOPLE[side]}</text><text x="${SHEET - 16}" y="52" font-size="20" font-weight="500" text-anchor="end" fill="#323b48">rota.txt</text>
    <path d="M14 63H${SHEET - 14}" stroke="#10151c" stroke-width="1.6"/>
    ${Array.from({ length: LINES }, (_, i) => `<path d="M14 ${FIRST - 26 + LINE * (i + 1)}H${SHEET - (i === LINES - 1 ? 30 : 14)}" stroke="#b9c8e2" stroke-width="1.2"/><text x="19" y="${FIRST - 26 + LINE * i + 35}" font-size="19" fill="#46536b">${i + 1}</text><text data-under="${side}" x="46" y="${FIRST - 26 + LINE * i + 35}" font-size="24" font-weight="500" fill="#10151c"></text>`).join("")}
  </g>
  <g transform="translate(${SHEETS[side] + SHEET / 2 + 6} 10) scale(.88)">
    <path d="M-38 6H38L45 40Q45 45 40 45H-40Q-45 45-45 40Z" fill="#0a1222" opacity=".28" transform="translate(5 6)"/>
    <path d="M-19 12V6Q-19-1-12-1H12Q19-1 19 6V12" fill="none" stroke="#3b475d" stroke-width="7"/><path d="M-19 12V6Q-19-1-12-1H12Q19-1 19 6V12" fill="none" stroke="#dfe5ee" stroke-width="4"/>
    <path d="M-38 8H38L45 40Q45 44 40 44H-40Q-45 44-45 40Z" fill="url(#o-navy)"/><path d="M-38 8H38L45 40Q45 44 40 44H-40Q-45 44-45 40Z" fill="none" stroke="url(#o-edge)" stroke-width="1.6"/>
    <rect x="-45" y="36" width="90" height="8" rx="4" fill="#081a40"/><rect x="-43" y="36.6" width="84" height="2.2" rx="1.1" fill="#8fb2f2" opacity=".7"/><path d="M-32 13H20" stroke="#fff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>
  </g>`, " object-part history-sheet");

/** A changed line is a slip of paper stuck over the old one. */
const slips = (side: Side): string => layer(Array.from({ length: LINES }, (_, i) => `
  <g data-slip="${side}" data-home="${SHEETS[side]} ${FIRST + LINE * i}" style="display: none">
    <rect data-shade x="9" y="4" width="${SHEET - 20}" height="46" rx="3" fill="#0a1222"/>
    <rect x="10" y="5" width="${SHEET - 20}" height="46" rx="3" fill="#7f9fd6"/><rect x="9" y="4" width="${SHEET - 20}" height="45" rx="3" fill="url(#history-slip)"/><rect x="9" y="4" width="7" height="45" rx="3" fill="#0b57c9"/><path d="M18 5.2H${SHEET - 14}" stroke="#fff" stroke-width="1.8"/>
    <text x="21" y="35" font-size="19" fill="#26364f">${i + 1}</text><text data-word x="46" y="35" font-size="24" font-weight="500" fill="#10151c"></text>
    <g data-clash><rect x="9" y="4" width="${SHEET - 20}" height="46" rx="3" fill="url(#o-dark)"/><rect x="9" y="4" width="${SHEET - 20}" height="46" rx="3" fill="none" stroke="url(#o-edge)" stroke-width="1.6"/><text x="21" y="35" font-size="19" fill="#fff">${i + 1}</text><text data-word x="46" y="35" font-size="24" font-weight="500" fill="#fff"></text></g>
  </g>`).join(""), " object-part history-sheet");

const [wellX, wellY, wellW, wellH] = WELL;
const TRAY = layer(`
  <rect x="21" y="417" width="610" height="222" rx="18" fill="#0a1222" opacity=".3"/>
  <rect x="17" y="413" width="608" height="220" rx="17" fill="#5b6880"/><rect x="14" y="408" width="608" height="220" rx="17" fill="url(#o-steel)" filter="url(#o-cast)"/><rect x="15" y="409" width="606" height="218" rx="16" fill="none" stroke="url(#o-edge)" stroke-width="2.4"/>
  <rect x="${wellX}" y="${wellY}" width="${wellW - 2}" height="${wellH - 4}" rx="10" fill="url(#history-floor)" filter="url(#o-hollow)"/>
  ${ROWS.map((y) => `<path d="M${wellX + 8} ${y - 1}H${wellX + wellW - 12}" stroke="#060c1a" stroke-width="7" stroke-linecap="round" opacity=".7"/><path d="M${wellX + 8} ${y + 2.6}H${wellX + wellW - 12}" stroke="#8ea0c0" stroke-width="1" opacity=".35"/>`).join("")}
  <rect x="${wellX}" y="${wellY}" width="${wellW - 2}" height="${wellH - 4}" rx="10" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.4" transform="translate(1 1.4)"/><rect x="${wellX}" y="${wellY}" width="${wellW - 2}" height="${wellH - 4}" rx="10" fill="none" stroke="#38445a" stroke-width="2"/>
  ${[...PEOPLE, OWNER].map((name, i) => `<text x="27" y="${(ROWS[i] ?? 0) + 8}" font-size="23" font-weight="600" fill="#fff" fill-opacity=".7" transform="translate(.8 1.1)">${name}</text><text x="27" y="${(ROWS[i] ?? 0) + 8}" font-size="23" font-weight="600" fill="#10151c">${name}</text>`).join("")}`);

const MARKUP = `
${layer(`<defs>
  <linearGradient id="history-paper" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#f7f9fc"/><stop offset="1" stop-color="#e3e9f1"/></linearGradient>
  <linearGradient id="history-curl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#e6ebf3"/><stop offset="1" stop-color="#9aa8be"/></linearGradient>
  <linearGradient id="history-slip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6efff"/><stop offset="1" stop-color="#bcd3fb"/></linearGradient>
  <linearGradient id="history-floor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2740"/><stop offset="1" stop-color="#2f3d5a"/></linearGradient>
  <radialGradient id="history-green" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#2f9e69"/><stop offset=".5" stop-color="#17784a"/><stop offset="1" stop-color="#0b4a2c"/></radialGradient>
  <radialGradient id="history-seal" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#6ea2ff"/><stop offset=".5" stop-color="#1c5fd2"/><stop offset="1" stop-color="#0a327c"/></radialGradient>
  <clipPath id="history-well"><rect x="${wellX + 1}" y="${wellY + 1}" width="${wellW - 4}" height="${wellH - 6}" rx="9"/></clipPath>
  <clipPath id="history-face"><circle r="${DISC}"/></clipPath>
</defs>`)}
${TRAY}
${layer(`<g clip-path="url(#history-well)"><g data-slide><g data-socket><circle r="25" fill="#0a1222" opacity=".75"/><circle r="25" fill="none" stroke="#a9bbdb" stroke-width="2" stroke-dasharray="7 6.1"/></g><g data-cables></g><g data-discs></g></g></g>`)}
${sheet(0)}${sheet(1)}${slips(0)}${slips(1)}
${([0, 1] as const).flatMap((side) => Array.from({ length: LINES }, (_, line) => `<button type="button" class="history-line" data-line="${side}" style="--x: ${SHEETS[side] + 9}; --y: ${FIRST + LINE * line}"><span class="visually-hidden"></span></button>`)).join("")}`;

const CONTROLS = `<div class="history-controls">${([
  ["merge", "Merge"],
  ["sign", "Sign"],
  ["left", "Keep left"],
  ["right", "Keep right"],
  ["reset", "Start again"],
] as const).map(([act, name]) => `<button type="button" class="btn btn-ghost" data-act="${act}">${name}</button>`).join("")}</div>`;

const disc = (n: number): string => {
  const name = (fill: string): string => `<text y="${n > 99 ? 5 : 6}" font-size="${n > 99 ? 19 : 23}" font-weight="700" text-anchor="middle" fill="${fill}">R${n}</text>`;
  return `
  <circle cx="7" cy="9" r="${DISC}" fill="#040914" opacity=".5"/>
  <circle cx="3" cy="4.4" r="${DISC}" fill="#46536b"/><circle data-green cx="3" cy="4.4" r="${DISC}" fill="#06321d"/><circle cx="1.5" cy="2.2" r="${DISC}" fill="#7887a0"/><circle data-green cx="1.5" cy="2.2" r="${DISC}" fill="#0b4a2c"/>
  <circle r="${DISC}" fill="url(#o-dome)"/>
  <circle r="26.6" fill="none" stroke="#3b475d" stroke-opacity=".55" stroke-width="3" stroke-dasharray="1.6 1.88"/>${name("#10151c")}
  <g clip-path="url(#history-face)"><g data-spread><circle r="${DISC}" fill="url(#history-green)"/><circle r="26.6" fill="none" stroke="#04301a" stroke-opacity=".6" stroke-width="3" stroke-dasharray="1.6 1.88"/>${name("#fff")}</g></g>
  <circle r="${DISC - 0.8}" fill="none" stroke="url(#o-edge)" stroke-width="1.8"/>
  <g transform="translate(19 19)"><circle r="8" fill="#0a1222"/><path d="M-6.5 5.4A8.4 8.4 0 0 0 8.2 1.6" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.3"/>
    <g data-seal><circle data-far r="12.5" fill="#040914" opacity=".45"/><circle cx="1" cy="1.6" r="12.5" fill="#062256"/><circle r="12.5" fill="url(#history-seal)"/><circle r="12" fill="none" stroke="url(#o-edge)" stroke-width="1.2"/><path d="M-5.4.4-1.6 4.4 5.6-4" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
};
const cable = `<path class="history-cable-edge" pathLength="1"/><path class="history-cable" pathLength="1"/><path class="history-cable-shine" pathLength="1"/><path class="history-cable-pulse" pathLength="1"/><g data-plug><circle r="8" cx="2" cy="3" fill="#040914" opacity=".5"/><circle r="8" fill="url(#o-dome)"/><circle r="8" fill="none" stroke="#33405a" stroke-width="1.2"/><circle r="2.6" fill="#1b2539"/></g>`;

interface Disc {
  readonly made: Revision;
  readonly el: SVGGElement;
  readonly spread: SVGElement | null;
  readonly greens: readonly SVGElement[];
  readonly seal: SVGElement | null;
  readonly far: SVGElement | null;
  readonly here: Spring;
  readonly stamp: Spring;
  wait: number;
  green: number;
  x: number;
  y: number;
}

interface Cable {
  readonly el: SVGGElement;
  readonly paths: readonly SVGPathElement[];
  readonly plug: SVGElement | null;
  /** The revisions at its ends. A cable without a second end is a merge that stopped. */
  readonly from: number;
  to: number | null;
  grown: number;
}

interface Slip {
  readonly el: SVGElement;
  readonly shade: SVGElement | null;
  readonly clash: SVGElement | null;
  readonly words: readonly SVGElement[];
  readonly under: SVGElement | undefined;
  readonly name: Element | null;
  readonly home: string;
  readonly x: Spring;
  text: string;
  lift: number;
  mark: number;
  struck: number;
  linger: number;
  changed: boolean;
}

export const history: ObjectKind = {
  width: WIDTH,
  height: HEIGHT,
  label: "Two people’s sheets of one file, and its revisions as discs on cables below them. Press a line to change it.",
  markup: MARKUP,
  controls: CONTROLS,
  run(stage) {
    const file = createHistory();
    const sheets = [0, 1].map((side) =>
      stage.findAll<SVGSVGElement>(".history-sheet").filter((_, i) => i % 2 === side),
    );
    const slide = stage.find<SVGGElement>("[data-slide]");
    const socket = stage.find<SVGGElement>("[data-socket]");
    const holdCables = stage.find<SVGGElement>("[data-cables]");
    const holdDiscs = stage.find<SVGGElement>("[data-discs]");
    const lineButtons = ([0, 1] as const).map((side) => stage.findAll<HTMLButtonElement>(`[data-line="${side}"]`));
    const acts = stage.findAll<HTMLButtonElement>("[data-act]");
    const frame = stage.el.parentElement ?? stage.el;
    const controls = stage.find<HTMLElement>(".history-controls");

    const lines = ([0, 1] as const).map((side) => {
      const under = stage.findAll<SVGElement>(`[data-under="${side}"]`);
      return stage.findAll<SVGElement>(`[data-slip="${side}"]`).map((el, i): Slip => ({
        el,
        shade: el.querySelector<SVGElement>("[data-shade]"),
        clash: el.querySelector<SVGElement>("[data-clash]"),
        words: Array.from(el.querySelectorAll<SVGElement>("[data-word]")),
        under: under[i],
        name: lineButtons[side]?.[i]?.firstElementChild ?? null,
        home: el.getAttribute("data-home") ?? "0 0",
        x: new Spring(0, 110, 19),
        text: "",
        lift: 0,
        mark: 0,
        struck: 0,
        linger: 0,
        changed: false,
      }));
    });

    const discs = new Map<number, Disc>();
    let cables: Cable[] = [];
    let offset = 0;
    let waiting = 0;
    let shake = 0;
    let quiet = 0;
    let wait = 1.6;
    /** Whether a visitor's own work is on the table. */
    let theirs = false;

    const piece = (into: SVGGElement, inside: string): SVGGElement => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
      el.innerHTML = inside;
      into.append(el);
      return el;
    };
    const join = (from: number, to: number | null, grown = 0): void => {
      const el = piece(holdCables, cable);
      cables.push({ el, from, to, grown, paths: Array.from(el.querySelectorAll("path")), plug: el.querySelector<SVGElement>("[data-plug]") });
    };

    /** Bring the drawing in line with the file. `flew` says the changes came from the other sheet, `stay` how long they show. */
    const sync = (flew: boolean, stay = flew ? 0.75 : 0.35): void => {
      const newest = Math.max(...file.revisions.map((one) => one.column));
      // Far behind or not, what a merge joins stays: its cables start there.
      const [base] = file.open;
      const kept = file.revisions.filter((one) => one.column > newest - SEEN || file.open.includes(one) || base?.parents.includes(one.n));
      for (const [n, one] of discs) {
        if (kept.includes(one.made)) continue;
        one.el.remove();
        discs.delete(n);
      }
      cables = cables.filter((one) => {
        const stays = discs.has(one.from) && (one.to === null ? file.stopped.length > 0 : discs.has(one.to));
        if (!stays) one.el.remove();
        return stays;
      });
      for (const made of kept) {
        if (discs.has(made.n)) continue;
        const el = piece(holdDiscs, disc(made.n));
        discs.set(made.n, {
          made,
          el,
          spread: el.querySelector<SVGElement>("[data-spread]"),
          greens: Array.from(el.querySelectorAll<SVGElement>("[data-green]")),
          seal: el.querySelector<SVGElement>("[data-seal]"),
          far: el.querySelector<SVGElement>("[data-far]"),
          here: new Spring(0, 170, 20),
          stamp: new Spring(0, 210, 23),
          // A merge comes when its two cables have reached it.
          wait: made.parents.length > 1 ? 0.3 : 0.1,
          green: 0,
          x: START + made.column * STEP,
          y: ROWS[made.by],
        });
        for (const parent of made.parents) if (discs.has(parent)) join(parent, made.n);
      }
      if (file.stopped.length > 0 && !cables.some((one) => one.to === null)) {
        const joined = new Set(file.revisions.flatMap((one) => one.parents));
        for (const head of kept) if (!joined.has(head.n)) join(head.n, null);
      }
      lines.forEach((slips, side) => {
        slips.forEach((slip, i) => {
          const text = file.sheet(side as Side)[i] ?? "";
          slip.changed = file.changed(side as Side, i);
          if (text === slip.text) return;
          if (slip.text !== "") {
            slip.mark = 1;
            slip.lift = 1;
            slip.linger = stay;
            slip.x.x = flew ? (side === 0 ? ACROSS : -ACROSS) : 0;
            slip.x.v = 0;
          } else if (slip.under) slip.under.textContent = text;
          slip.text = text;
          for (const word of slip.words) word.textContent = text;
          if (slip.name) slip.name.textContent = `Change line ${i + 1} on ${PEOPLE[side]}’s sheet. It says: ${text}`;
        });
      });
      const next = !theirs ? [] : file.stopped.length > 0 ? ["left", "right"] : file.unsigned ? ["sign"] : file.forked ? ["merge"] : [];
      for (const button of acts) button.classList.toggle("history-next", next.includes(button.getAttribute("data-act") ?? ""));
    };

    /** Everything that can be done, by a visitor or by the people themselves. */
    const act = (what: string): string => {
      const before = file.stopped.length;
      const said =
        what === "merge" ? file.merge()
        : what === "sign" ? file.sign()
        : what === "left" ? file.keep(0)
        : what === "right" ? file.keep(1)
        : file.reset();
      if (what === "reset") {
        for (const one of discs.values()) one.el.remove();
        discs.clear();
      }
      if (what === "merge" && (file.stopped.length > 0 || before > 0)) shake = 1;
      if (what === "reset") sync(false, 0);
      else sync(true);
      return said;
    };
    const change = (side: Side, line: number): string => {
      const said = file.edit(side, line);
      sync(false);
      return said;
    };
    const visitor = (does: () => string): void => {
      theirs = true;
      quiet = QUIET;
      stage.say(does());
      stage.touched();
    };
    lineButtons.forEach((buttons, side) =>
      buttons.forEach((button, line) => button.addEventListener("click", () => visitor(() => change(side as Side, line)))),
    );
    for (const button of acts) button.addEventListener("click", () => visitor(() => act(button.getAttribute("data-act") ?? "")));
    for (const place of [frame, controls]) {
      place.addEventListener("pointermove", (event) => {
        if ((event as PointerEvent).pointerType === "mouse") quiet = Math.max(quiet, AIMING);
      });
    }
    /** Somebody moving through the buttons with the keyboard is taking part. */
    const byKeyboard = (): boolean => {
      const at = document.activeElement;
      return at !== null && (frame.contains(at) || controls.contains(at)) && at.matches(":focus-visible");
    };

    /** What the file's people do next, from wherever things stand. */
    const goOn = (): void => {
      if (file.stopped.length > 0) {
        act(Math.random() < 0.5 ? "left" : "right");
        wait = between(3, 4.5);
      } else if (file.unsigned) {
        act("sign");
        wait = between(2.8, 4.5);
      } else if (file.forked && (file.ahead(0) + file.ahead(1) > 3 || Math.random() < 0.72)) {
        act("merge");
        wait = file.stopped.length > 0 ? between(3, 4.2) : between(2.2, 3.4);
      } else {
        // Whoever has done nothing yet is the more likely one to write.
        const behind: Side = file.ahead(0) > file.ahead(1) ? 1 : 0;
        const level = file.ahead(0) === file.ahead(1);
        const side: Side = level ? (Math.random() < 0.5 ? 0 : 1) : Math.random() < 0.85 ? behind : ((1 - behind) as Side);
        const other = (1 - side) as Side;
        const theirLines = Array.from({ length: LINES }, (_, i) => i).filter((i) => file.changed(other, i));
        const free = Array.from({ length: LINES }, (_, i) => i).filter((i) => !file.changed(0, i) && !file.changed(1, i));
        const from = theirLines.length > 0 && (free.length === 0 || Math.random() < 0.3) ? theirLines : free;
        change(side, from[Math.floor(Math.random() * from.length)] ?? 0);
        wait = file.forked ? between(1.6, 2.6) : between(0.9, 2);
      }
    };

    sync(false);
    stage.say(HELLO);

    const mergeSlot = (): number => Math.max(...file.revisions.map((one) => one.column)) + 1;

    return {
      lead: 9,
      step(dt) {
        if (stage.auto) {
          quiet -= dt;
          if (quiet <= 0 && byKeyboard()) quiet = QUIET;
          if (quiet <= 0) {
            if (theirs) {
              theirs = false;
              stage.say(HELLO);
              sync(false);
              wait = 0.6;
            }
            wait -= dt;
            if (wait <= 0) goOn();
          }
        }

        for (const one of cables) {
          const end = one.to === null ? 0.5 : 1;
          one.grown = Math.min(end, one.grown + dt * 2.4);
        }
        const newest = Math.max(...file.revisions.map((one) => one.column));
        offset = ease(offset, Math.max(0, START + newest * STEP - NEWEST), 4, dt);
        const [base, ...tips] = file.open;
        for (const one of discs.values()) {
          // A head stops at the edge of the tray, and does not slide out, until its merge is old news.
          const held = one.made === base ? false : tips.includes(one.made) || (base?.parents.includes(one.made.n) && tips.every((tip) => tip === base));
          one.x = ease(one.x, Math.max(START + one.made.column * STEP, held ? START + offset : 0), 9, dt);
          one.wait -= dt;
          one.here.to = one.wait <= 0 ? 1 : 0;
          one.here.step(dt);
          one.stamp.to = one.made.signed && one.here.x > 0.9 ? 1 : 0;
          one.stamp.step(dt);
          if (one.made.trusted && one.stamp.x > 0.93) one.green = Math.min(1, one.green + dt * 2.2);
        }
        shake = ease(shake, 0, 2.6, dt);
        waiting = ease(waiting, file.forked ? 1 : 0, 7, dt);
        lines.forEach((slips) =>
          slips.forEach((slip, i) => {
            slip.x.step(dt);
            const landed = Math.abs(slip.x.x) < 2;
            if (landed) slip.lift = ease(slip.lift, 0, 11, dt);
            if (landed && slip.lift < 0.05) slip.linger -= dt;
            if (!slip.changed && slip.linger <= 0) slip.mark = ease(slip.mark, 0, 6, dt);
            if (slip.changed) slip.mark = ease(slip.mark, 1, 14, dt);
            slip.struck = ease(slip.struck, file.stopped.includes(i) ? 1 : 0, 9, dt);
          }),
        );
      },
      draw() {
        const t = stage.t;
        const calm = stage.calm ? 0 : 1;
        sheets.forEach((parts, side) => {
          const turn = Math.sin(t * 0.8 + side * 2.1) * 0.55 * calm;
          const lift = Math.sin(t * 1.1 + side * 1.3) * 0.25 * calm;
          for (const part of parts) part.style.transform = `translateY(${lift.toFixed(3)}%) rotate(${turn.toFixed(3)}deg)`;
        });
        lines.forEach((slips) =>
          slips.forEach((slip) => {
            const seen = slip.mark > 0.01;
            slip.el.style.display = seen ? "" : "none";
            // What lies under a slip is seen again only once the slip has covered it.
            if (slip.under && slip.under.textContent !== slip.text && Math.abs(slip.x.x) < 2 && slip.lift < 0.3) slip.under.textContent = slip.text;
            if (!seen) return;
            const [x = 0, y = 0] = slip.home.split(" ").map(Number);
            const arc = slip.x.x === 0 ? 0 : Math.sin((Math.min(Math.abs(slip.x.x), ACROSS) / ACROSS) * Math.PI) * 12;
            const tremble = slip.struck * Math.sin(t * 46) * (shake * 7) * calm;
            const size = 1 + slip.lift * 0.05;
            slip.el.setAttribute("transform", `translate(${(x + slip.x.x + tremble - SHEET * 0.5 * (size - 1)).toFixed(2)} ${(y - arc - slip.lift * 7).toFixed(2)}) scale(${size.toFixed(3)})`);
            slip.el.style.opacity = clamp(slip.mark, 0, 1).toFixed(3);
            slip.shade?.setAttribute("transform", `translate(${(2.4 + slip.lift * 8).toFixed(2)} ${(3.4 + slip.lift * 11).toFixed(2)})`);
            slip.shade?.setAttribute("opacity", (0.26 - slip.lift * 0.08).toFixed(3));
            if (slip.clash) slip.clash.style.opacity = slip.struck.toFixed(3);
          }),
        );

        slide.setAttribute("transform", `translate(${(-offset).toFixed(2)} 0)`);
        const slot = { x: START + mergeSlot() * STEP, y: ROWS[2] };
        socket.setAttribute("transform", `translate(${slot.x} ${slot.y}) rotate(${(calm * t * 9).toFixed(2)})`);
        socket.style.opacity = waiting.toFixed(3);

        for (const one of discs.values()) {
          const phase = t * 1.1 + one.made.n * 1.7;
          one.y = ROWS[one.made.by] + Math.sin(phase) * 1.9 * calm;
          const here = clamp(one.here.x, 0, 1.1);
          const near = one.stamp.x > 0.05 && one.stamp.x < 1 ? Math.sin(clamp(one.stamp.x, 0, 1) * Math.PI) * 0.07 : 0;
          const size = 1 + (1 - here) * 0.9 - near;
          one.el.setAttribute("transform", `translate(${one.x.toFixed(2)} ${one.y.toFixed(2)}) scale(${size.toFixed(3)}) rotate(${(Math.sin(phase * 0.7) * 2.4 * calm).toFixed(2)})`);
          one.el.style.opacity = clamp(here * 1.6, 0, 1).toFixed(3);
          const stamped = clamp(one.stamp.x, 0, 1);
          one.seal?.setAttribute("transform", `translate(${((1 - stamped) * -14).toFixed(2)} ${((1 - stamped) * -20).toFixed(2)}) scale(${(1 + (1 - stamped) * 2).toFixed(3)})`);
          if (one.seal) one.seal.style.opacity = clamp(one.stamp.x * 2.4, 0, 1).toFixed(3);
          one.far?.setAttribute("transform", `translate(${(2 + (1 - stamped) * 9).toFixed(2)} ${(3 + (1 - stamped) * 12).toFixed(2)})`);
          if (one.spread) one.spread.style.clipPath = `circle(${(one.green * 62).toFixed(2)}px at 49px 49px)`;
          for (const green of one.greens) green.style.opacity = one.green.toFixed(3);
        }

        cables.forEach((one, i) => {
          const from = discs.get(one.from);
          const to = one.to === null ? null : discs.get(one.to);
          if (!from) return;
          const end = to ?? slot;
          const sag = 5 + Math.sin(t * 1.2 + i * 1.9) * 2.6 * calm;
          const half = (end.x - from.x) * 0.52;
          const [x1, y1, x2, y2] = [from.x + half, from.y + sag, end.x - half, end.y + sag];
          const path = `M${from.x.toFixed(1)} ${from.y.toFixed(1)}C${x1.toFixed(1)} ${y1.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
          const loose = one.to === null;
          one.paths.forEach((el) => {
            el.setAttribute("d", path);
            if (!el.classList.contains("history-cable-pulse")) el.setAttribute("stroke-dasharray", `${one.grown.toFixed(3)} 2`);
          });
          // A light runs along the cables that are not settled yet.
          const pulse = one.paths[3];
          const live = !loose && calm === 1 && to !== null && to !== undefined && !to.made.trusted && one.grown === 1;
          if (pulse) {
            pulse.style.opacity = live ? "1" : "0";
            pulse.setAttribute("stroke-dasharray", "0.12 2");
            pulse.setAttribute("stroke-dashoffset", (0.12 - ((t * 0.55 + i * 0.37) % 1.3)).toFixed(3));
          }
          if (one.plug) {
            one.plug.style.display = loose || one.grown < 1 ? "" : "none";
            const u = 0.5 * one.grown + 0.5 * one.grown * one.grown * (3 - 2 * one.grown);
            const v = 1 - u;
            const along = (a: number, b: number, c: number, d: number): number => v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
            const jolt = loose ? Math.sin(t * 40) * shake * 4 * calm : 0;
            one.plug.setAttribute("transform", `translate(${(along(from.x, x1, x2, end.x) + jolt).toFixed(1)} ${along(from.y, y1, y2, end.y).toFixed(1)})`);
          }
        });
      },
    };
  },
};
