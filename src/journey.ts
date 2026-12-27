/**
 * What a move from one page to another was: which project it was about, and
 * whether it went back. No page needed, so the tests can ask it anything.
 */

/** The project whose own page this address is: not the index, not a release. */
export function projectAt(url: string): string | undefined {
  return /^\/projects\/([a-z0-9-]+)\/(?:index\.html)?$/.exec(new URL(url).pathname)?.[1];
}

/**
 * The project a move is about: the one being opened, or else the one being
 * left. With the Back button it is the one being left first: its name returns
 * to the link it came from.
 */
export function projectBetween({ from, to, steps }: Pick<Move, "from" | "to" | "steps">): string | undefined {
  return steps < 0 ? (projectAt(from) ?? projectAt(to)) : (projectAt(to) ?? projectAt(from));
}

/** One of the places on the star map: home, the projects, or a project. Not a release, not a file. */
export function isPlace(url: string): boolean {
  return /^\/(?:home|projects(?:\/[a-z0-9-]+)?)\/(?:index\.html)?$/.test(new URL(url).pathname);
}

const depth = (url: string): number =>
  new URL(url).pathname
    .replace(/index\.html$/, "")
    .split("/")
    .filter(Boolean).length;

export interface Move {
  readonly from: string;
  readonly to: string;
  /** How many steps the browser's own history moved, or 0 for a link. */
  readonly steps: number;
  /** The page being opened offers the one being left as its next project. */
  readonly nextIsWhereYouWere: boolean;
}

/** Back in the browser's history, up a level, or to the project before this one. */
export function wentBack({ from, to, steps, nextIsWhereYouWere }: Move): boolean {
  if (steps !== 0) return steps < 0;
  return nextIsWhereYouWere || depth(to) < depth(from);
}
