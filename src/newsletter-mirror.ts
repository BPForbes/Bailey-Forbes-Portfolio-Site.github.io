/**
 * The newsletter's own topic choice, and how it follows the page's topic filter.
 *
 * The "Newsletter topics" boxes copy the filter until the reader ticks or unticks
 * one of them; from then on the filter no longer changes them, until "Match my
 * filter" copies it again. The functions here are pure, so the tests run them in
 * Node; src/newsletter.ts wires them to the form. Nothing here writes the filter.
 *
 * Topics mean "items tagged with ANY chosen topic", the same OR match the filter
 * shows (matchesSelection in src/topics.ts). No topic chosen means everything.
 */
import { TOPICS, matchesSelection } from "./topics.js";

/** The boxes' selection (canonical TOPICS order) and whether the reader has changed it. */
export interface Mirror {
  readonly selected: readonly string[];
  readonly edited: boolean;
}

/** Known topic ids from `ids`, without repeats, in TOPICS order. */
export function canonicalTopics(ids: Iterable<string>): string[] {
  const wanted = new Set(ids);
  return TOPICS.filter((topic) => wanted.has(topic.id)).map((topic) => topic.id);
}

/** Copy the filter's selection and follow it again. */
export function mirrorReset(filter: Iterable<string>): Mirror {
  return { selected: canonicalTopics(filter), edited: false };
}

/** The filter changed: copy it, unless the reader has edited the boxes. */
export function mirrorOnFilter(m: Mirror, filter: Iterable<string>): Mirror {
  return m.edited ? m : mirrorReset(filter);
}

/** The reader ticked (`on`) or unticked one box: the boxes stop following the filter. */
export function mirrorOnEdit(m: Mirror, id: string, on: boolean): Mirror {
  const next = new Set(m.selected);
  if (on) next.add(id);
  else next.delete(id);
  return { selected: canonicalTopics(next), edited: true };
}

/** True when the boxes hold exactly the filter's selection ("Match my filter" has nothing to do). */
export function mirrorMatches(m: Mirror, filter: Iterable<string>): boolean {
  const wanted = canonicalTopics(filter);
  return wanted.length === m.selected.length && wanted.every((id, index) => m.selected[index] === id);
}

/** Something the newsletter can send about: a project tile or an experience role, with its chip topics. */
export interface Tagged {
  readonly id: string;
  readonly topics: readonly string[];
}

/**
 * The ids of the items tagged with any chosen topic, in page order. `undefined` when no
 * topic is chosen (everything: the request sends no list); an empty list matches nothing.
 */
export function matchingIds(items: readonly Tagged[], selected: readonly string[]): string[] | undefined {
  if (selected.length === 0) return undefined;
  const chosen = new Set(selected);
  return items.filter((item) => matchesSelection(item.topics, chosen)).map((item) => item.id);
}

/**
 * The projects to email: those a chosen topic matches plus those ticked by name, in page
 * order. `undefined` when neither narrows it (every project); an empty list matches nothing.
 */
export function projectChoice(items: readonly Tagged[], topics: readonly string[], ticked: Iterable<string>): string[] | undefined {
  const wanted = new Set(ticked);
  if (!topics.length && !wanted.size) return undefined;
  const matched = new Set(matchingIds(items, topics) ?? []);
  return items.filter((item) => matched.has(item.id) || wanted.has(item.id)).map((item) => item.id);
}

/**
 * The projects to tick by name for a stored subscription: those the stored topics do not
 * already account for. None when it covers every project, since no tick means every project.
 */
export function restoredTicks(items: readonly Tagged[], topics: readonly string[], subscribed: readonly string[], all: boolean): string[] {
  if (all) return [];
  const matched = new Set(matchingIds(items, topics) ?? []);
  const wanted = new Set(subscribed);
  return items.filter((item) => wanted.has(item.id) && !matched.has(item.id)).map((item) => item.id);
}
