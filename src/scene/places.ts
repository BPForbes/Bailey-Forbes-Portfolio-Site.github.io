import type { Vec } from "./flight.js";

/**
 * Where everything is in the scene, and where its words come from.
 *
 * The words are never written here. `from` names the part of the plain page that
 * holds them (src/scene/words.ts copies it), so there is one text, and somebody
 * who never opens the scene misses nothing.
 */
export type Look =
  | "earth" | "moon" | "relay" | "station" | "star"
  | "keyquorum" | "flinstone" | "qpu" | "homework-central" | "devops-team" | "mitm-lab" | "emr";

export interface Place {
  readonly id: string;
  readonly name: string;
  readonly look: Look;
  readonly at: Vec;
  readonly radius: number;
  /** The id of the part of the plain page that holds its words. */
  readonly from: string;
  /** Part of a constellation: which one, and the date beside the name. */
  readonly of?: "experience";
  readonly year?: string;
}

/** In the order of the story: "Next stop" goes down this list. */
export const PLACES: readonly Place[] = [
  { id: "home", name: "Home", look: "earth", at: [0, 0, 0], radius: 70, from: "overview" },
  { id: "keyquorum", name: "KeyQuorum", look: "keyquorum", at: [270, 10, -430], radius: 46, from: "project-keyquorum" },
  { id: "flinstone", name: "Flinstone Kernel", look: "flinstone", at: [-150, -70, -640], radius: 44, from: "project-flinstone" },
  { id: "qpu", name: "QPU", look: "qpu", at: [-500, 90, -390], radius: 36, from: "project-qpu" },
  { id: "homework-central", name: "Homework Central", look: "homework-central", at: [-780, 0, -790], radius: 50, from: "project-homework-central" },
  { id: "devops-team", name: "DevOps Multi-Agent Team", look: "devops-team", at: [-300, 150, -1080], radius: 30, from: "project-devops-team" },
  { id: "mitm-lab", name: "Extending MiTM via reverse shells", look: "mitm-lab", at: [200, -120, -1090], radius: 50, from: "project-mitm" },
  { id: "emr", name: "Electronic medical record", look: "emr", at: [600, 50, -890], radius: 42, from: "project-emr" },
  // The career, newest first. Education is the lowest star, today the highest.
  { id: "stop-now", name: "Republic Bank & Trust Company", look: "star", at: [980, 330, -150], radius: 13, from: "stop-panel-now", of: "experience", year: "Now" },
  { id: "stop-2026", name: "Homework Central migration", look: "star", at: [880, 262, -250], radius: 10, from: "role-homework-central-migration", of: "experience", year: "2026" },
  { id: "stop-2025", name: "Baker Hill", look: "star", at: [990, 190, -330], radius: 10, from: "role-baker-hill-intern", of: "experience", year: "2025" },
  { id: "stop-2023", name: "Flinstone", look: "star", at: [870, 120, -400], radius: 10, from: "stop-panel-2023", of: "experience", year: "2023" },
  { id: "stop-emr", name: "Electronic medical record", look: "star", at: [960, 40, -450], radius: 10, from: "role-emr-client-project", of: "experience", year: "2021" },
  { id: "stop-iu", name: "Indiana University", look: "star", at: [850, -30, -430], radius: 10, from: "role-iu-homework-central-tutor", of: "experience", year: "2021" },
  { id: "stop-ground", name: "Education", look: "star", at: [900, -115, -350], radius: 10, from: "education", of: "experience", year: "Launch" },
  { id: "skills", name: "Skills", look: "station", at: [520, 60, 130], radius: 24, from: "skills" },
  { id: "about", name: "Off the clock", look: "moon", at: [-250, 30, 90], radius: 26, from: "about" },
  { id: "contact", name: "Contact", look: "relay", at: [215, 84, 130], radius: 10, from: "contact" },
];

/** What "Next stop" and the count of places go by: the constellation is one stop, entered at today. */
export const STOPS: readonly Place[] = PLACES.filter((place) => place.of === undefined || place.id === "stop-now");

/** The name a stop goes by. */
export const stopName = (place: Place): string => (place.id === "stop-now" ? "Experience" : place.name);

const stopOf = (place: Place): Place => (place.of === undefined ? place : STOPS.find(({ of }) => of === place.of) ?? place);

/** Where the story goes on from here. */
export function nextStop(place: Place | undefined): Place {
  const index = place === undefined ? 0 : STOPS.indexOf(stopOf(place));
  return STOPS[(index + 1) % STOPS.length]!;
}

/** The stars either side of one, along the line of the career. */
export function neighbours(place: Place): { readonly later: Place | undefined; readonly earlier: Place | undefined } {
  const line = PLACES.filter(({ of }) => of !== undefined && of === place.of);
  const index = line.indexOf(place);
  return { later: index > 0 ? line[index - 1] : undefined, earlier: index < 0 ? undefined : line[index + 1] };
}

/** The place a link of the site's own leads to, or undefined where only the page itself will do. */
export function placeFor(href: string, base: string): Place | undefined {
  const url = new URL(href, base);
  const project = /^\/projects\/([a-z0-9-]+)\/$/.exec(url.pathname)?.[1];
  if (project !== undefined) return url.hash === "" ? PLACES.find(({ id }) => id === project) : undefined;
  if (url.pathname !== "/home/") return undefined;
  if (url.hash === "") return PLACES[0];
  const part = url.hash.slice(1);
  if (part === "experience") return PLACES.find(({ id }) => id === "stop-now");
  return PLACES.find(({ id, from }) => id === part || from === part);
}
