/**
 * Flinstone's disk system: an open drive that never stops, and a map of its 32
 * clusters. The arm goes about its own work; point at a cluster and it goes
 * there, waits for the disk to bring it round, and reads it.
 *
 * It is an illustration. The kernel's real disk is in the lab on the same page.
 */
import { armAngle, clusterAt, clusterPath, clusterPlace, CENTRE, CLUSTERS, headAt, INNER, OUTER, PIVOT, RING } from "./clusters.js";
import { between, clamp, ease, Spring, TAU, turnTo, type ObjectKind, type Point } from "./stage.js";

/** How fast the motor turns the disk, in radians a second. */
const SPEED = 4.3;
/** How long the arm stays with a cluster after the pointer has gone. */
const STAY = 1.2;

/**
 * The drive is the one object with light and grain on it: a polished platter is
 * what the thing is. The others are flat (flat.ts). Light comes from the upper left.
 */
const MATERIALS = `
<linearGradient id="disk-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3f6fa"/><stop offset=".35" stop-color="#cdd5e1"/><stop offset=".7" stop-color="#9ca9bc"/><stop offset="1" stop-color="#6f7c93"/></linearGradient>
<linearGradient id="disk-dark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#56627a"/><stop offset=".5" stop-color="#333f56"/><stop offset="1" stop-color="#182236"/></linearGradient>
<linearGradient id="disk-navy" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b62b4"/><stop offset=".3" stop-color="#1d4189"/><stop offset=".75" stop-color="#102b62"/><stop offset="1" stop-color="#081a40"/></linearGradient>
<linearGradient id="disk-tube" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6f7c93"/><stop offset=".22" stop-color="#fbfcfe"/><stop offset=".5" stop-color="#c3ccda"/><stop offset=".8" stop-color="#7b88a0"/><stop offset="1" stop-color="#4d5a72"/></linearGradient>
<linearGradient id="disk-edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".45" stop-color="#fff" stop-opacity=".1"/><stop offset=".6" stop-color="#0a1530" stop-opacity=".1"/><stop offset="1" stop-color="#0a1530" stop-opacity=".6"/></linearGradient>
<linearGradient id="disk-round" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".14" stop-color="#fff" stop-opacity=".5"/><stop offset=".34" stop-color="#fff" stop-opacity=".06"/><stop offset=".7" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
<radialGradient id="disk-dome" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fbfcfe"/><stop offset=".45" stop-color="#b7c2d2"/><stop offset="1" stop-color="#56637b"/></radialGradient>
<filter id="disk-cast" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4" result="n"/><feColorMatrix in="n" values="0 0 0 0 .04  0 0 0 0 .08  0 0 0 0 .18  .55 0 0 0 -.17" result="g"/><feComposite in="g" in2="SourceAlpha" operator="in" result="gg"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gg"/></feMerge></filter>
<filter id="disk-hollow" x="-.05" y="-.05" width="1.1" height="1.1"><feComponentTransfer in="SourceAlpha" result="inv"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer><feGaussianBlur in="inv" stdDeviation="9"/><feOffset dx="7" dy="9"/><feComposite in2="SourceAlpha" operator="in" result="s"/><feColorMatrix in="s" values="0 0 0 0 .01  0 0 0 0 .03  0 0 0 0 .09  0 0 0 .85 0" result="c"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="c"/></feMerge></filter>
<symbol id="disk-screw" viewBox="-12 -12 24 24"><circle r="11" fill="#1b2539" opacity=".55" cx=".8" cy="1.2"/><circle r="10.4" fill="url(#disk-dome)"/><circle r="10.4" fill="none" stroke="#46536b" stroke-width=".7"/><path d="M0-5.4 1.7-2.9 4.7-2.7 3.4 0 4.7 2.7 1.7 2.9 0 5.4-1.7 2.9-4.7 2.7-3.4 0-4.7-2.7-1.7-2.9Z" fill="#182236"/></symbol>
<path id="disk-arm" fill-rule="evenodd" d="M0-27C-24-27-42-21-64-18L-168-7.5-246-3Q-252-3-252 0T-246 3L-168 7.5-64 18C-42 21-24 27 0 27A27 27 0 0 0 0-27ZM-58-8.5-132-3Q-135 0-132 3L-58 8.5Q-50 0-58-8.5Z"/>`;

const HINT = "Point at a cluster to send the arm there. Drag the arm, or spin the disk.";
const SHELL = "M30 8H610Q632 8 632 30V180L624 188V252L632 260V410Q632 432 610 432H30Q8 432 8 410V260L16 252V188L8 180V30Q8 8 30 8Z";
const CORNER = "M520 408Q512 366 548 352 582 340 604 296L604 398Q604 412 590 412H524Z";
const RIBBON = "M546 312C566 268 590 262 588 214";
const layer = (inside: string): string =>
  `<svg class="object-layer" viewBox="0 0 640 440" aria-hidden="true" focusable="false">${inside}</svg>`;
const screw = (x: number, y: number, size: number): string =>
  `<use href="#disk-screw" x="${x}" y="${y}" width="${size}" height="${size}"/>`;
const hubScrews = Array.from({ length: 6 }, (_, i) =>
  screw(33 * Math.cos((i * TAU) / 6) - 6.5, 33 * Math.sin((i * TAU) / 6) - 6.5, 13),
).join("");

const MARKUP = `
${layer(`
  <defs>${MATERIALS}</defs>
  <g filter="url(#disk-cast)"><path d="${SHELL}" fill="url(#disk-steel)"/></g>
  <path d="${SHELL}" fill="none" stroke="url(#disk-edge)" stroke-width="2.5"/>
  <path d="M246 20C356 20 410 74 440 122L578 152Q612 160 612 194V388Q612 420 580 420H246A200 200 0 0 1 246 20Z" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
  <g filter="url(#disk-hollow)"><path d="M246 23C354 23 407 77 437 125L576 155Q609 163 609 195V387Q609 417 579 417H246A197 197 0 0 1 246 23Z" fill="url(#disk-dark)"/></g>
  ${screw(20, 20, 22)}${screw(598, 20, 22)}${screw(20, 398, 22)}${screw(428, 62, 20)}${screw(600, 122, 18)}
  <rect x="456" y="25" width="132" height="64" rx="4" fill="#f9fbfe"/><path d="M456 49V29Q456 25 460 25H584Q588 25 588 29V49Z" fill="#12306b"/>
  <text x="466" y="42.5" font-size="13" font-weight="700" fill="#fff">Flinstone Kernel</text>
  <text x="466" y="66" font-size="13" font-weight="600" fill="#0b1f45">32 clusters</text><text x="466" y="82" font-size="13" fill="#0b1f45">512 bytes each</text>
  <rect x="456" y="25" width="132" height="64" rx="4" fill="none" stroke="#0b1f45" stroke-opacity=".25"/>
  <circle cx="69" cy="400" r="7" fill="#26334d"/><circle cx="69" cy="400" r="4.5" fill="#1d5a44"/>
  <circle cx="253" cy="225" r="184" fill="#0d1628"/><circle cx="252" cy="223.5" r="183.5" fill="#77849b"/>`)}
<div class="object-part disk-led" data-led></div>
<div class="disk-platter"></div>
<svg class="object-part disk-face" data-clusters viewBox="-181 -181 362 362" aria-hidden="true" focusable="false">${Array.from({ length: CLUSTERS }, (_, i) => `<path d="${clusterPath(i)}"/>`).join("")}</svg>
<canvas class="object-part disk-face" data-ink></canvas>
${layer(`
  <circle cx="250" cy="220" r="181.5" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="1.3"/>
  <circle cx="250" cy="220" r="60" fill="#0d1628" opacity=".28"/><circle cx="250" cy="220" r="56" fill="url(#disk-steel)"/>
  <circle cx="250" cy="220" r="55" fill="none" stroke="url(#disk-edge)" stroke-width="2"/><circle cx="250" cy="220" r="43" fill="none" stroke="#42506a" stroke-opacity=".45"/>`)}
<svg class="object-part disk-hub" data-hub viewBox="-56 -56 112 112" aria-hidden="true" focusable="false">${hubScrews}<circle r="13" fill="url(#disk-dark)"/></svg>
<button type="button" class="object-knob disk-face" data-disk><span class="visually-hidden">Spin the disk. The left and right arrow keys push it either way.</span></button>
<div class="disk-face disk-casts" aria-hidden="true">
  <svg class="object-part disk-arm is-mirror" data-arm viewBox="-290 -50 370 100"><use href="#disk-arm" fill="#26344f"/></svg>
  <svg class="object-part disk-arm is-shade" data-arm viewBox="-290 -50 370 100"><use href="#disk-arm" fill="#040b1c"/></svg>
</div>
${layer(`<path d="${RIBBON}" fill="none" stroke="#081327" stroke-width="13" stroke-opacity=".45" transform="translate(4 6)"/><path d="${RIBBON}" fill="none" stroke="#2a4f9c" stroke-width="12"/><path d="${RIBBON}" fill="none" stroke="#7f9fdd" stroke-width="7" stroke-opacity=".25"/>`)}
<button type="button" class="object-knob disk-pivot" data-pivot><span class="visually-hidden">Move the arm. The up and down arrow keys take it out and in.</span></button>
<svg class="object-part disk-arm" data-arm viewBox="-290 -50 370 100" aria-hidden="true" focusable="false">
  <path d="M14-20 62-34Q74 0 62 34L14 20Z" fill="url(#disk-navy)"/><path d="M22-12 55-22Q62 0 55 22L22 12Z" fill="#0b1630"/>
  <use href="#disk-arm" fill="url(#disk-steel)"/><use href="#disk-arm" fill="none" stroke="url(#disk-edge)" stroke-width="1.6"/>
  <rect x="-259" y="-7" width="15" height="14" rx="2" fill="#1b2741"/><circle class="disk-head" data-head cx="-252" r="4"/>
  <circle r="22" fill="url(#disk-dome)"/><circle r="21.5" fill="none" stroke="#46536b" stroke-opacity=".7"/><circle r="12" fill="url(#disk-dark)"/>${screw(-9, -9, 18)}
  <path class="disk-grip" data-grip d="M34-40H-286V40H34Z" fill="transparent"/>
</svg>
${layer(`<path d="${CORNER}" fill="#050b1a" opacity=".45" transform="translate(3 5)"/><path d="${CORNER}" fill="url(#disk-steel)"/><path d="${CORNER}" fill="none" stroke="url(#disk-edge)" stroke-width="2"/>${screw(532, 378, 19)}${screw(580, 372, 19)}`)}`;

const CONTROLS = `
<div class="disk-map">
  <div class="disk-cells" aria-hidden="true">${"<i></i>".repeat(CLUSTERS)}</div>
  <input type="range" data-map min="0" max="${CLUSTERS - 1}" value="0" step="1" aria-label="Cluster to read" autocomplete="off" />
</div>`;

export const disk: ObjectKind = {
  width: 640,
  height: 440,
  label: "Illustration: an open hard drive. Its disk turns while the arm writes to it.",
  markup: MARKUP,
  controls: CONTROLS,
  run(stage) {
    const ink = stage.find<HTMLCanvasElement>("[data-ink]");
    const pen = stage.canvas(ink, [-181, -181, 362, 362]);
    const face = stage.find<SVGElement>("[data-clusters]");
    const sectors = Array.from(face.children) as SVGElement[];
    const hub = stage.find<SVGElement>("[data-hub]");
    const led = stage.find<HTMLElement>("[data-led]");
    const head = stage.find<SVGElement>("[data-head]");
    const arms = stage.findAll<SVGElement>("[data-arm]");
    const map = stage.find<HTMLInputElement>("[data-map]");
    const cells = Array.from(stage.find<HTMLElement>(".disk-cells").children) as HTMLElement[];
    /** How lately the head was over each cluster, 1 to 0. */
    const heat = new Float32Array(CLUSTERS);
    const shown = new Float32Array(CLUSTERS).fill(-1);

    let turn = 0;
    let spin = SPEED;
    let diskHand: number | null = null;
    let grabbedAt = 0;
    const arm = new Spring(armAngle(150), 620, 34);
    let armHand = false;
    let ring = 0;
    let wait = 0.4;
    let bit = 0;
    let writing = true;
    let from: readonly [number, number] | null = null;
    let wear = 0;
    let glow = 0;
    let shake = 0;

    /** The cluster a visitor asked for, and how long the arm still stays with it. */
    let asked: number | null = null;
    let stay = 0;
    let pointed = false;
    let found = false;

    const angleFrom = (at: Point, centre: readonly [number, number]): number =>
      Math.atan2(at.y - centre[1], at.x - centre[0]);

    const ask = (cluster: number): void => {
      if (asked === cluster && stay > 0) return;
      asked = cluster;
      stay = STAY;
      found = false;
      map.value = String(cluster);
      arm.to = armAngle(clusterPlace(cluster).radius);
      stage.say(`Cluster ${cluster}: the arm is on its way.`);
      if (stage.calm) {
        // Nothing travels: the disk is simply where that cluster is under the head.
        const over = headAt(arm.to);
        turn = Math.atan2(over.y, over.x) - clusterPlace(cluster).angle;
      }
      stage.touched();
    };

    map.addEventListener("input", () => {
      ask(Number(map.value));
      pointed = false;
      stay = STAY * 3;
    });
    map.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || event.buttons !== 0) return;
      const box = map.getBoundingClientRect();
      pointed = true;
      ask(clamp(Math.floor(((event.clientX - box.left) / box.width) * CLUSTERS), 0, CLUSTERS - 1));
    });
    map.addEventListener("pointerleave", () => {
      pointed = false;
    });

    stage.hold({
      grip: stage.find("[data-disk]"),
      button: stage.find("[data-disk]"),
      down(at) {
        diskHand = turn;
        grabbedAt = angleFrom(at, CENTRE) - turn;
      },
      move(at) {
        diskHand = turn + turnTo(turn, angleFrom(at, CENTRE) - grabbedAt);
      },
      up() {
        diskHand = null;
      },
      press() {
        spin += 16;
      },
      nudge(x) {
        spin += x * 9;
      },
    });

    let track = 150;
    const seek = (radius: number): void => {
      track = clamp(radius, INNER + 4, OUTER - 4);
      arm.to = armAngle(track);
      asked = null;
    };
    stage.hold({
      grip: stage.find("[data-grip]"),
      button: stage.find("[data-pivot]"),
      down() {
        armHand = true;
        asked = null;
        stage.say(HINT);
      },
      move(at) {
        arm.to = clamp(Math.atan2(PIVOT[1] - at.y, PIVOT[0] - at.x), armAngle(OUTER - 2), armAngle(INNER + 2));
      },
      up() {
        armHand = false;
        wait = 0.5;
      },
      press() {
        seek(between(80, 164));
        wait = 1.6;
      },
      nudge(x, y) {
        seek(track - (y || -x) * 14);
        wait = 1.6;
      },
    });

    stage.say(HINT);

    return {
      lead: 6,
      step(dt) {
        if (diskHand !== null) spin += (turnTo(turn, diskHand) * 900 - spin * 55) * dt;
        else spin = ease(spin, stage.auto ? SPEED : 0, stage.auto ? 0.8 : 1.6, dt);
        turn += spin * dt;

        if (asked !== null) {
          // Count down only once it has been read, and only when nobody points at it.
          if (found && !pointed && (stay -= dt) <= 0 && stage.auto) {
            asked = null;
            wait = 0.2;
            stage.say(HINT);
          }
        } else if (!armHand && stage.auto && (wait -= dt) <= 0) {
          // Its own work: a few turns on one ring, then on to another.
          ring = Math.random() < 0.6 ? (ring + 1) % 4 : Math.floor(between(0, 4));
          seek(OUTER - (ring + between(0.25, 0.75)) * RING);
          wait = between(0.35, 1.4);
        }

        const over = headAt(arm.step(dt));
        const [c, n] = [Math.cos(turn), Math.sin(turn)];
        const x = over.x * c + over.y * n;
        const y = over.y * c - over.x * n;
        const under = clusterAt(Math.hypot(x, y), Math.atan2(y, x));

        if ((bit -= Math.abs(spin) * dt) <= 0) {
          writing = !writing;
          bit = writing ? between(0.1, 0.95) : between(0.05, 0.14);
        }
        const settled = Math.abs(arm.v) < 0.2;
        const reads = asked !== null && under === asked && settled;
        const writes = armHand || (asked === null && writing && settled && Math.abs(spin) > 0.3);
        if (reads && !found) {
          found = true;
          stage.say(`Cluster ${asked}: found it. 512 bytes read.`);
        }
        if (from && writes) {
          pen.strokeStyle = armHand ? "#0a3aa8" : "#1450c8";
          pen.lineWidth = armHand ? 3.6 : 4.6;
          pen.lineCap = "round";
          pen.beginPath();
          pen.moveTo(from[0], from[1]);
          pen.lineTo(x, y);
          pen.stroke();
        }
        from = [x, y];
        if ((wear += dt * Math.min(1, Math.abs(spin) / SPEED)) > 0.2) {
          wear = 0;
          pen.save();
          pen.globalCompositeOperation = "destination-out";
          pen.fillStyle = "rgb(0 0 0 / 0.07)";
          pen.fillRect(-181, -181, 362, 362);
          pen.restore();
        }
        for (let i = 0; i < CLUSTERS; i++) heat[i] = ease(heat[i] ?? 0, 0, 1.6, dt);
        if (under !== null && (writes || reads)) heat[under] = 1;
        glow = ease(glow, writes || reads ? 1 : 0.15, 30, dt);
        shake = ease(shake, clamp((Math.abs(spin) - 14) / 26, 0, 1), 8, dt);
      },
      draw() {
        ink.style.transform = hub.style.transform = face.style.transform = `rotate(${turn}rad)`;
        for (const one of arms) one.style.transform = `rotate(${arm.x}rad)`;
        led.style.opacity = String(glow);
        head.style.opacity = asked !== null && found ? "1" : "0";
        for (let i = 0; i < CLUSTERS; i++) {
          const value = Math.round((heat[i] ?? 0) * 25) / 25 + (i === asked ? 2 : 0);
          if (value === shown[i]) continue;
          shown[i] = value;
          const [cell, sector] = [cells[i], sectors[i]];
          const strength = String(value % 2 === 0 && value > 0 ? 0 : value % 2);
          cell?.style.setProperty("--heat", strength);
          cell?.classList.toggle("is-asked", i === asked);
          sector?.style.setProperty("--heat", strength);
          sector?.classList.toggle("is-asked", i === asked);
        }
        const by = shake > 0.01 && !stage.calm ? 3 * shake : 0;
        stage.el.style.translate = by ? `${(Math.random() - 0.5) * by}px ${(Math.random() - 0.5) * by}px` : "";
      },
      resized() {
        from = null;
      },
    };
  },
};
