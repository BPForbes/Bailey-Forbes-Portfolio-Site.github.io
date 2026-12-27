import { projectAt } from "./journey.js";
import { createSheet } from "./sheet.js";
const PROJECTS = [
  { world: "keyquorum", name: "KeyQuorum", href: "/projects/keyquorum/" },
  { world: "flinstone", name: "Flinstone Kernel", href: "/projects/flinstone/" },
  { world: "qpu", name: "QPU", href: "/projects/qpu/" },
  { world: "homework-central", name: "Homework Central", href: "/projects/homework-central/" },
  { world: "devops-team", name: "DevOps Multi-Agent Team", href: "/projects/devops-team/" },
  { world: "mitm-lab", name: "Extending MiTM via reverse shells", href: "/projects/mitm-lab/" },
  { world: "emr", name: "Electronic medical record", href: "/projects/emr/" }
];
const PLACES = [
  { world: "earth", name: "Home", as: "Launch", href: "/home/" },
  { world: "keyquorum", name: "Projects", as: "Seven planets", href: "/projects/", inside: PROJECTS },
  { world: "career", name: "Experience", as: "Constellation", href: "/home/#experience" },
  { world: "station", name: "Skills", as: "Station", href: "/home/#skills" },
  { world: "moon", name: "Off the clock", as: "Moon", href: "/home/#about" },
  { world: "dish", name: "Contact", as: "Ground station", href: "/home/#contact" }
];
function linkTo({ world, name, as, href }, drawn) {
  const link = document.createElement("a");
  link.href = href;
  const here = projectAt(new URL(href, window.location.href).href);
  const current = here === void 0 ? !href.includes("#") && window.location.pathname === href : here === projectAt(window.location.href);
  if (current) link.setAttribute("aria-current", "page");
  link.innerHTML = drawn ? `<img src="/images/worlds/${world}.svg" alt="" width="200" height="200" decoding="async" />` : "";
  const words = document.createElement("span");
  words.className = "map-name";
  words.textContent = name;
  link.append(words);
  if (as !== void 0) {
    const kind = document.createElement("span");
    kind.className = "map-as";
    kind.textContent = as;
    link.append(kind);
  }
  return link;
}
function mountStarMap() {
  const toggle = document.querySelector(".nav-toggle");
  if (!toggle) return;
  const sheet = createSheet({ id: "nav-sheet", title: "Star map" });
  sheet.dialog.classList.add("star-map");
  const list = document.createElement("ol");
  list.className = "map";
  for (const place of PLACES) {
    const item = document.createElement("li");
    item.append(linkTo(place, place.inside === void 0));
    if (place.inside) {
      const planets = document.createElement("ul");
      for (const project of place.inside) {
        const planet = document.createElement("li");
        planet.append(linkTo(project, true));
        planets.append(planet);
      }
      item.append(planets);
    }
    list.append(item);
  }
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Star map");
  nav.append(list);
  sheet.body.append(nav);
  toggle.addEventListener("click", () => {
    sheet.open(toggle, list.querySelector("[aria-current]") ?? list.querySelector("a"));
  });
  list.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) sheet.close();
  });
}
export {
  PLACES,
  mountStarMap
};
