/**
 * The line under the menu that says where you are.
 *
 * On a project page it sits under "Projects". On the home page it follows the
 * section being read and glides from one link to the next, and between pages
 * the browser carries it across (src/page-motion.ts). It is drawn, not
 * announced: `aria-current` on the links is what assistive technology reads.
 */
const SECTIONS: Readonly<Record<string, string>> = {
  projects: "projects",
  experience: "experience",
  skills: "experience",
  about: "about",
  "off-the-clock": "about",
  contact: "contact",
};

/** What crosses this line, 40% down the screen, is what is being read. */
const LINE = 0.4;

const isHome = (): boolean => document.body.getAttribute("data-page") === "home";

function linkFor(list: HTMLElement, section: string | undefined): HTMLElement | null {
  const name = section === undefined ? undefined : SECTIONS[section];
  return name === undefined ? null : list.querySelector<HTMLElement>(`[data-nav="${name}"]`);
}

/** The link for where the page opens. */
function startingLink(list: HTMLElement): HTMLElement | null {
  if (!isHome()) return list.querySelector<HTMLElement>("[aria-current]");
  if (window.scrollY === 0) return linkFor(list, window.location.hash.slice(1));
  const line = window.innerHeight * LINE;
  const read = Object.keys(SECTIONS).filter((id) => {
    const box = document.getElementById(id)?.getBoundingClientRect();
    return box !== undefined && box.top <= line && box.bottom > line;
  });
  return linkFor(list, read.at(-1));
}

/** Put the line under a link, or take it away. Makes the line the first time. */
function draw(list: HTMLElement, current: HTMLElement | null): HTMLElement {
  let marker = list.querySelector<HTMLElement>(".nav-marker");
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

/** Draw the line before the first paint, so a page change can carry it across. */
export function placeNavMarker(): void {
  const list = document.querySelector<HTMLElement>(".nav-links");
  // A page out of memory has its line already, under what is being read.
  if (list && !list.querySelector(".nav-marker")) draw(list, startingLink(list));
}

export function mountNavMarker(): void {
  const list = document.querySelector<HTMLElement>(".nav-links");
  if (!list || !("IntersectionObserver" in window)) return;
  let current = startingLink(list);
  const marker = draw(list, current);
  // The first placement is where the page starts, not a journey.
  requestAnimationFrame(() => marker.setAttribute("data-ready", ""));
  new ResizeObserver(() => draw(list, current)).observe(list);

  if (!isHome()) return;
  const inView = new Set<string>();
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
    { rootMargin: `-${LINE * 100}% 0px -${(1 - LINE) * 100 - 1}% 0px` },
  );
  for (const id of Object.keys(SECTIONS)) {
    const section = document.getElementById(id);
    if (section) watch.observe(section);
  }
}
