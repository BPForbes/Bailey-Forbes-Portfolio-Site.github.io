/**
 * "Your choice": what a reader chose, as three labelled rows (Topics, Experience,
 * Projects), for the confirm and welcome emails and the preferences answer.
 *
 * Only ids reach this module after the Worker's allowlists, and it checks them again:
 * an id the maps do not know is dropped, and every word shown comes from TOPIC_LABELS,
 * ROLE_LABELS or PROJECTS, never from the request. The HTML escapes every label and value.
 */
import { ROLE_LABELS, TOPIC_LABELS } from '../topics.mjs';
import { PROJECTS } from './update.mjs';
import { FONTS, LIGHT } from './tokens.mjs';
import { escapeHtml, labelledRows } from './parts.mjs';

export const CHOICE_TITLE = 'Your choice';
export const ALL = 'All';
export const NONE = 'None';
const SEPARATOR = ' · ';

/** Keys of `choiceVariables` that hold markup already built and escaped here. */
export const CHOICE_RAW_HTML = ['CHOICE_HTML'];

const labelsOf = (ids, labelOf) => (Array.isArray(ids) ? ids : []).map(labelOf).filter((label) => typeof label === 'string');
const own = (map, id) => (typeof id === 'string' && Object.hasOwn(map, id) ? map[id] : undefined);

/** `kinds` as `{ projects, experience }` (or a list of kind names); absent parts follow the lists. */
function kindsFrom(kinds, projects) {
  const list = Array.isArray(kinds) ? { projects: kinds.includes('projects'), experience: kinds.includes('experience') } : (kinds ?? {});
  return {
    projects: typeof list.projects === 'boolean' ? list.projects : !(Array.isArray(projects) && projects.length === 0),
    experience: list.experience === true,
  };
}

/**
 * The choice as data: `topics` is a list of labels ([] for none, since topics never
 * narrow by themselves); `experience` and `projects` are "All", "None" or a list of names.
 * `roles` or `projects` undefined (or empty while its kind is on) means every one.
 */
export function choiceLists({ kinds, projects, roles, topics } = {}) {
  const on = kindsFrom(kinds, projects);
  const roleNames = labelsOf(roles, (id) => own(ROLE_LABELS, id));
  const projectNames = labelsOf(projects, (id) => own(PROJECTS, id)?.name);
  return {
    topics: labelsOf(topics, (id) => own(TOPIC_LABELS, id)),
    experience: !on.experience ? NONE : (roleNames.length ? roleNames : ALL),
    projects: !on.projects ? NONE : (projectNames.length ? projectNames : ALL),
  };
}

const shown = (value) => (Array.isArray(value) ? (value.length ? value.join(SEPARATOR) : NONE) : value);

/** Three rows `[label, value]`: Topics, Experience, Projects. */
export function choiceRows(choice) {
  const lists = choiceLists(choice);
  return [['Topics', shown(lists.topics)], ['Experience', shown(lists.experience)], ['Projects', shown(lists.projects)]];
}

const title = () => `<div class="tx-label" style="margin:0 0 8px;font-family:${FONTS.mono};font-size:11px;line-height:16px;letter-spacing:.18em;text-transform:uppercase;color:${LIGHT.label}">${escapeHtml(CHOICE_TITLE)}</div>`;

/** The block in HTML: a small title, then the rows in a hairline box. */
export const choiceHtml = (rows) => `<div style="margin:0 0 20px">${title()}${labelledRows(rows)}</div>`;

/** The same block as plain text: the title, then `LABEL: value` per row, as the HTML shows them. */
export const choiceText = (rows) => [CHOICE_TITLE, ...rows.map(([label, value]) => `${label.toUpperCase()}: ${value}`)].join('\n');

/**
 * Template variables for a choice. CHOICE_TEXT ends with a blank line because the
 * templates set it directly before the next line, so an empty one leaves no gap.
 */
export function choiceVariables(choice) {
  const rows = choiceRows(choice);
  return { CHOICE_HTML: choiceHtml(rows), CHOICE_TEXT: `${choiceText(rows)}\n\n` };
}
