import { prefersReducedMotion } from "./display.js";
const SLIDE = { duration: 460, easing: "cubic-bezier(0.2, 0, 0, 1)" };
const cutAt = (less) => `inset(-6rem -6rem ${less} -6rem)`;
const WHOLE = cutAt("0px");
const CLEAR = "rgba(0, 0, 0, 0)";
let seenAt = globalThis.scrollY ?? 0;
globalThis.addEventListener?.("scroll", () => seenAt = window.scrollY, { passive: true });
function placesOf(rows, box) {
  const first = rows.find((row) => !row.hidden)?.offsetTop ?? 0;
  return {
    tops: rows.map((row) => row.offsetTop - first),
    heights: rows.map((row) => row.offsetHeight),
    end: box.offsetHeight
  };
}
function slideFrom(what, shift) {
  const from = shift + new DOMMatrixReadOnly(getComputedStyle(what).transform).m42;
  if (Math.abs(from) >= 0.5) what.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], SLIDE);
  return from;
}
function uncover(what, more) {
  const still = /^inset\(\S+ \S+ ([\d.]+)px/.exec(getComputedStyle(what).clipPath)?.[1] ?? 0;
  what.animate([{ clipPath: cutAt(`${more + Number(still)}px`) }, { clipPath: WHOLE }], SLIDE);
}
function foldUp(panel, shift) {
  panel.setAttribute("data-leaving", "");
  slideFrom(panel, shift);
  const fold = panel.animate([{ clipPath: WHOLE, opacity: 1 }, { clipPath: cutAt("100%"), opacity: 0 }], { ...SLIDE, fill: "forwards" });
  fold.onfinish = () => stopLeaving(panel);
}
function stopLeaving(panel) {
  if (!panel?.hasAttribute("data-leaving")) return;
  panel.getAnimations().forEach((one) => one.cancel());
  panel.removeAttribute("data-leaving");
}
function pictureOf(row) {
  const picture = document.createElement("div");
  picture.className = row.className;
  Object.assign(picture.dataset, row.dataset, { picture: "" });
  picture.append(...Array.from(row.cloneNode(true).childNodes));
  picture.querySelectorAll("[id]").forEach((one) => one.removeAttribute("id"));
  picture.setAttribute("aria-hidden", "true");
  picture.inert = true;
  return picture;
}
function foldInto(row, picture, height, less) {
  row.append(picture);
  const from = height - (parseFloat(getComputedStyle(row.firstElementChild ?? row).paddingBottom) || 0);
  const cut = (foot) => `inset(${from}px 0 ${foot}px)`;
  const fold = picture.animate([{ clipPath: cut(0), opacity: 1 }, { clipPath: cut(less), opacity: 0 }], { ...SLIDE, fill: "forwards" });
  fold.onfinish = () => picture.remove();
}
function goAlong(one, shift, over) {
  const { position, backgroundColor } = getComputedStyle(one);
  if (position !== "static" && position !== "relative") return 0;
  const { top, bottom, height } = one.getBoundingClientRect();
  const page = window.innerHeight;
  if (height === 0 || Math.max(bottom, bottom + shift) < -page || Math.min(top, top + shift) > 2 * page) return 0;
  const from = slideFrom(one, shift);
  if (over && backgroundColor === CLEAR) {
    const ground = { backgroundColor: getComputedStyle(document.body).backgroundColor };
    one.animate([ground, ground], SLIDE);
  }
  return from;
}
function slideAround(box, above, below, sky) {
  for (let at = box; at !== null && at !== document.body; at = at.parentElement) {
    const { position, backgroundColor } = getComputedStyle(at);
    if (position === "sticky") return;
    const band = backgroundColor !== CLEAR;
    const foot = at.offsetTop + at.offsetHeight;
    let up = 0;
    let down = 0;
    for (const one of Array.from(at.parentElement?.children ?? [])) {
      if (one === at || one === sky || !(one instanceof HTMLElement)) continue;
      if (one.offsetTop < foot) up = Math.min(up, goAlong(one, above, band));
      else down = Math.max(down, goAlong(one, below, band));
    }
    if (band && up !== down) {
      const boxShadow = [up, down].map((y) => `0 ${y}px ${backgroundColor}`).join(", ");
      at.animate([{ boxShadow }, { boxShadow }], SLIDE);
    }
  }
}
function settleRows({ rows, box, before, chosen, panels = [], was = -1, picture, cell, sky, hold = true }) {
  const now = placesOf(rows, box);
  const same = (key) => now[key].every((value, index) => value === before[key][index]);
  if (now.end === before.end && same("tops") && same("heights")) return;
  panels.forEach(stopLeaving);
  box.querySelectorAll("[data-picture]").forEach((one) => one.remove());
  if (hold) window.scrollBy({ top: (now.tops[chosen] ?? 0) - (before.tops[chosen] ?? 0), behavior: "instant" });
  if (hold && panels.length > 0) rows[chosen]?.scrollIntoView({ block: "nearest", behavior: "instant" });
  const scrolled = window.scrollY - seenAt;
  seenAt = window.scrollY;
  if (prefersReducedMotion()) return;
  const grown = now.end - before.end;
  const shifts = rows.map((_, index) => (before.tops[index] ?? 0) - (now.tops[index] ?? 0) + scrolled);
  rows.forEach((row, index) => {
    slideFrom(row, shifts[index] ?? 0);
    const height = now.heights[index] ?? 0;
    const more = height - (before.heights[index] ?? 0);
    if (more > 0) uncover(row, more);
    else if (more < 0 && index === was && picture) foldInto(row, picture, height, -more);
  });
  if (sky) {
    slideFrom(sky, scrolled);
    const { backgroundColor } = getComputedStyle(sky);
    if (grown > 0) uncover(sky, grown);
    else sky.animate([`0 ${-grown}px ${backgroundColor}`, `0 0 ${backgroundColor}`].map((boxShadow) => ({ boxShadow })), SLIDE);
  }
  slideAround(box, scrolled, scrolled - grown, sky);
  if (cell) {
    if (grown > 0) uncover(cell, grown);
    return;
  }
  const closed = panels[was];
  if (closed && was !== chosen) foldUp(closed, shifts[was] ?? 0);
  const opened = panels[chosen];
  opened?.animate([{ clipPath: cutAt("100%"), opacity: 0 }, { clipPath: WHOLE, opacity: 1 }], SLIDE);
}
function turnPage(rows, box, before, direction, hold) {
  const grown = placesOf(rows, box).end - before.end;
  if (hold) window.scrollBy({ top: grown, behavior: "instant" });
  const scrolled = window.scrollY - seenAt;
  seenAt = window.scrollY;
  if (prefersReducedMotion()) return;
  const inside = { clipPath: "inset(0 -6rem)" };
  box.animate([inside, inside], SLIDE);
  for (const row of rows) row.animate([{ opacity: 0, transform: `translateY(${direction * 3}rem)` }, { opacity: 1, transform: "none" }], SLIDE);
  slideAround(box, scrolled, scrolled - grown);
}
export {
  SLIDE,
  pictureOf,
  placesOf,
  settleRows,
  turnPage
};
