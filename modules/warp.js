const LAYERS = 2;
const LINES = 90;
const SETTLE_MS = 180;
const root = document.documentElement;
function lines(layer) {
  let d = "";
  for (let line = 0; line < LINES; line += 1) {
    const angle = (line + layer / LAYERS) * 2.39996;
    const near = 0.08 + 0.72 * ((line * 7 + layer * 3) % LINES) / LINES;
    const far = near * 1.45 + 0.03;
    const [x, y] = [Math.cos(angle), Math.sin(angle)];
    d += `M${(x * near).toFixed(3)} ${(y * near).toFixed(3)}L${(x * far).toFixed(3)} ${(y * far).toFixed(3)}`;
  }
  return `<svg viewBox="-1 -1 2 2" preserveAspectRatio="xMidYMid slice"><path d="${d}" /></svg>`;
}
function worldIn(part) {
  return Array.from(part?.querySelectorAll("[data-world]") ?? []).find((el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.bottom > 0 && box.top < window.innerHeight && el.checkVisibility({ visibilityProperty: true });
  });
}
function worldFor(part) {
  return worldIn(part) ?? worldIn(part?.previousElementSibling);
}
function nameWorld(world) {
  world?.style.setProperty("view-transition-name", "world");
  return () => world?.style.removeProperty("view-transition-name");
}
function warp(trip) {
  const space = document.createElement("div");
  space.className = "warp";
  space.setAttribute("aria-hidden", "true");
  space.innerHTML = Array.from({ length: LAYERS }, (_, layer) => `<div>${lines(layer)}</div>`).join("");
  document.body.append(space);
  root.setAttribute("data-jump", "");
  const since = performance.now();
  const skip = (event) => {
    if (event.type === "wheel" && performance.now() - since < SETTLE_MS) return;
    trip.skipTransition();
  };
  const ways = ["keydown", "wheel", "touchstart"];
  for (const way of ways) window.addEventListener(way, skip, { passive: true, capture: true });
  const done = () => {
    for (const way of ways) window.removeEventListener(way, skip, { capture: true });
    space.remove();
    root.removeAttribute("data-jump");
  };
  trip.finished.then(done, done);
}
export {
  nameWorld,
  warp,
  worldFor
};
