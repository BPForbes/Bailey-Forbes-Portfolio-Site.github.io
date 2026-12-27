const SECTIONS = {
  projects: "projects",
  experience: "experience",
  skills: "experience",
  about: "about",
  "off-the-clock": "about",
  contact: "contact"
};
const LINE = 0.4;
const isHome = () => document.body.getAttribute("data-page") === "home";
function linkFor(list, section) {
  const name = section === void 0 ? void 0 : SECTIONS[section];
  return name === void 0 ? null : list.querySelector(`[data-nav="${name}"]`);
}
function startingLink(list) {
  if (!isHome()) return list.querySelector("[aria-current]");
  if (window.scrollY === 0) return linkFor(list, window.location.hash.slice(1));
  const line = window.innerHeight * LINE;
  const read = Object.keys(SECTIONS).filter((id) => {
    const box = document.getElementById(id)?.getBoundingClientRect();
    return box !== void 0 && box.top <= line && box.bottom > line;
  });
  return linkFor(list, read.at(-1));
}
function draw(list, current) {
  let marker = list.querySelector(".nav-marker");
  if (!marker) {
    marker = document.createElement("li");
    marker.className = "nav-marker";
    marker.setAttribute("role", "presentation");
    marker.setAttribute("aria-hidden", "true");
    list.append(marker);
  }
  list.querySelectorAll("[data-here]").forEach((link) => {
    if (link !== current) link.removeAttribute("data-here");
  });
  current?.setAttribute("data-here", "");
  const width = current?.offsetWidth ?? 0;
  marker.toggleAttribute("data-shown", width > 0);
  if (current && width > 0) {
    marker.style.setProperty("--x", `${current.offsetLeft}px`);
    marker.style.setProperty("--w", String(width));
  }
  return marker;
}
function placeNavMarker() {
  const list = document.querySelector(".nav-links");
  if (list && !list.querySelector(".nav-marker")) draw(list, startingLink(list));
}
function mountNavMarker() {
  const list = document.querySelector(".nav-links");
  if (!list || !("IntersectionObserver" in window)) return;
  let current = startingLink(list);
  const marker = draw(list, current);
  requestAnimationFrame(() => marker.setAttribute("data-ready", ""));
  new ResizeObserver(() => draw(list, current)).observe(list);
  if (!isHome()) return;
  const inView = /* @__PURE__ */ new Set();
  const watch = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) inView.add(target.id);
        else inView.delete(target.id);
      }
      const next = linkFor(list, Object.keys(SECTIONS).filter((id) => inView.has(id)).at(-1));
      if (next === current) return;
      current = next;
      draw(list, current);
    },
    { rootMargin: `-${LINE * 100}% 0px -${(1 - LINE) * 100 - 1}% 0px` }
  );
  for (const id of Object.keys(SECTIONS)) {
    const section = document.getElementById(id);
    if (section) watch.observe(section);
  }
}
export {
  mountNavMarker,
  placeNavMarker
};
