/**
 * The project-update broadcast: its template, the per-project section it is built from,
 * and the project names and kind labels the sections use.
 *
 * An issue reads as a lead story (the first project, with its picture and button), then a
 * compact story for every other project. `updateVariables` builds everything the template
 * fills in; the Worker's `updateBody` adds the subject. The template is never published to
 * Resend, because broadcasts take only html and text.
 */
import { escapeHtml } from './escape.mjs';
import { FONTS, FORM_URL, LIGHT } from './tokens.mjs';
import { TABLE, anchor, button, footer, hairline, masthead, page, tag, textLink, version } from './parts.mjs';

/**
 * How each portfolio project appears in an update email: its name as the site's
 * project page titles it, and that page. Its source repository is not here:
 * scripts/project-sources.mjs is the one place that maps projects to repositories, and
 * the sync sends it as each event's `source`. What changed also comes from the event,
 * never from here.
 *
 * @type {Record<string, { name: string, page: string }>}
 */
export const PROJECTS = {
  flinstone: { name: 'Flinstone Kernel', page: 'https://bailey-forbes.com/projects/flinstone/' },
  keyquorum: { name: 'KeyQuorum', page: 'https://bailey-forbes.com/projects/keyquorum/' },
  qpu: { name: 'QPU', page: 'https://bailey-forbes.com/projects/qpu/' },
  'homework-central': { name: 'Homework Central', page: 'https://bailey-forbes.com/projects/homework-central/' },
  emr: { name: 'Electronic medical record', page: 'https://bailey-forbes.com/projects/emr/' },
  'mitm-lab': { name: 'Extending MiTM via reverse shells', page: 'https://bailey-forbes.com/projects/mitm-lab/' },
};

/** A project id the map does not know: its id as the name, the home page as its link. */
export const projectInfo = (id) => PROJECTS[id] ?? { name: id || 'Bailey Forbes', page: 'https://bailey-forbes.com/home/' };

/** Project names joined for a sentence: "QPU", "KeyQuorum and QPU", "Flinstone Kernel, KeyQuorum and QPU". */
export function projectList(ids) {
  const names = ids.map((id) => projectInfo(id).name);
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** What kind of change an event is, in a word or two, for the email. */
export const KIND_LABELS = { promotion: 'Released to main', major: 'New major version', marked: 'Update' };

const REASON = 'You get this because you confirmed a subscription at bailey-forbes.com.';

/** Shown width of a release picture: twice the 264px column it replaced, so it stays sharp on high-density screens. */
const PICTURE_WIDTH = 528;
const NOTE_MAX = 600;
const ADDRESS_MAX = 300;
/** Reading speed in words per minute: WPM = (words / seconds) * 60, so seconds = (words / WPM) * 60. */
const WORDS_PER_MINUTE = 200;
const SECONDS_PER_MINUTE = 60;
const MIN_READ_MINUTES = 2;
const PREHEADER_MAX = 110;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const type = {
  eyebrow: `font-family:${FONTS.mono};font-size:11px;line-height:16px;letter-spacing:.18em;text-transform:uppercase`,
  body: `font-family:${FONTS.body};font-size:16px;line-height:1.6`,
  small: `font-family:${FONTS.body};font-size:15px;line-height:1.6`,
  display: (size) => `font-family:${FONTS.display};font-size:${size}px;line-height:1.2;font-weight:600`,
};

const eyebrow = (label, tone = 'label') => `<div class="tx-${tone}" style="margin:0 0 10px;${type.eyebrow};color:${LIGHT[tone]}">${escapeHtml(label)}</div>`;

const paragraph = (text, bottom) => `<p class="tx" style="margin:0 0 ${bottom}px;${type.body};color:${LIGHT.text}">${escapeHtml(text)}</p>`;

const quietLink = (label, href) => `<a class="tx-muted" style="font-family:${FONTS.body};font-size:14px;text-decoration:underline;color:${LIGHT.muted}" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;

const kindOf = (events) => {
  const labels = new Set(events.map((event) => KIND_LABELS[event.kind] ?? KIND_LABELS.marked));
  return labels.size === 1 ? [...labels][0] : KIND_LABELS.marked;
};

const versionsOf = (events) => [...new Set(events.map((event) => event.version).filter(Boolean))];

const tagRow = (events, info, titled) => {
  const versions = versionsOf(events);
  const name = titled ? ` &middot; ${quietLink(info.name, info.page)}` : '';
  return `<div class="tx-muted" style="margin:0 0 12px;line-height:26px;color:${LIGHT.muted}">${tag(kindOf(events))}${versions.length ? ` ${version(`Version ${versions.join(', ')}`)}` : ''}${name}</div>`;
};

const title = (text, href, size, className) => `<h2 class="tx ${className}" style="margin:0 0 ${size > 21 ? 16 : 8}px;${type.display(size)};color:${LIGHT.text}">`
  + `<a class="tx" style="color:${LIGHT.text};text-decoration:none" href="${escapeHtml(href)}">${escapeHtml(text)}</a></h2>`;

const changeList = (events) => {
  const items = events.map((event) => {
    const kind = KIND_LABELS[event.kind] ? ` <span class="tx-muted" style="font-family:${FONTS.mono};font-size:11px;text-transform:uppercase;color:${LIGHT.muted}">${escapeHtml(KIND_LABELS[event.kind])}</span>` : '';
    const summary = event.summary ? `<div class="tx" style="${type.small};color:${LIGHT.text}">${escapeHtml(event.summary)}</div>` : '';
    return `<li class="tx" style="margin:0 0 10px;${type.small};color:${LIGHT.text}">${anchor(event.title, event.href, '15px')}${kind}${summary}</li>`;
  }).join('');
  return `<ul style="margin:0 0 20px;padding-left:20px">${items}</ul>`;
};

/** The release picture, linked to the article. A GIF gets its still for Outlook, which shows only the first frame. */
function pictureHtml(image, article) {
  const width = Math.min(PICTURE_WIDTH, image.width);
  const height = Math.round((image.height * width) / image.width);
  const imgStyle = `display:block;box-sizing:border-box;max-width:100%;height:auto;border:1px solid ${LIGHT.hairline}`;
  const img = (src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(image.alt)}" width="${width}" height="${height}" class="bd-hair" style="${imgStyle}">`;
  const shown = image.still
    ? `<!--[if mso]>${img(image.still)}<![endif]--><!--[if !mso]><!-->${img(image.src)}<!--<![endif]-->`
    : img(image.src);
  return `<div style="margin:0 0 18px">${article ? `<a href="${escapeHtml(article)}">${shown}</a>` : shown}</div>`;
}

/** Plain-text form of one project, the same for the lead and a compact story. */
function sectionText(info, events, article, source) {
  const versions = versionsOf(events);
  return [
    `${info.name}${versions.length ? ` (version ${versions.join(', ')})` : ''}`,
    ...events.flatMap((event) => [
      `- ${event.title}${KIND_LABELS[event.kind] ? ` [${KIND_LABELS[event.kind]}]` : ''}`,
      ...(event.summary ? [`  ${event.summary}`] : []),
      `  ${event.href}`,
    ]),
    ...(article ? [`  Read what changed: ${article}`] : []),
    `  Project page: ${info.page}`,
    ...(source ? [`  Source: ${source}`] : []),
    '',
  ].join('\n');
}

const storyCell = (padding, inner) => `<table ${TABLE} width="100%"><tr><td style="padding:${padding}">${inner}</td></tr></table>`;

function leadHtml(info, events, article, source) {
  const single = events.length === 1;
  const image = events.map((event) => event.image).find(Boolean);
  const heading = single ? title(events[0].title, events[0].href, 28, 'lead-title') : title(info.name, info.page, 28, 'lead-title');
  const summary = single ? (events[0].summary ? paragraph(events[0].summary, 20) : '') : changeList(events);
  const primary = article ? `<div style="margin:0 0 18px">${button('Read what changed', article)}</div>` : '';
  const links = [textLink('Project page', info.page), ...(source ? [textLink('Source', source)] : [])].join(' &middot; ');
  return storyCell('30px 0 28px', tagRow(events, info, single) + heading + (image ? pictureHtml(image, article) : '') + summary + primary + `<div style="line-height:1.6">${links}</div>`);
}

function compactHtml(info, events, article, source) {
  const single = events.length === 1;
  const heading = single ? title(events[0].title, events[0].href, 21, 'story-title') : title(info.name, info.page, 21, 'story-title');
  const summary = single ? (events[0].summary ? paragraph(events[0].summary, 12) : '') : changeList(events);
  const more = article ? textLink('Read what changed →', article) : textLink('Project page →', info.page);
  return storyCell('24px 0', tagRow(events, info, single) + heading + summary + `<div style="line-height:1.6">${more}${source ? ` &nbsp; ${quietLink('Source', source)}` : ''}</div>`);
}

/**
 * One project's section of an update email, as HTML and as text. The lead form carries the
 * picture and the button; the default compact form has neither.
 *
 * @param {string} projectId
 * @param {{ title: string, href: string, kind?: string, version?: string, summary?: string, source?: string }[]} events
 * @param {{ lead?: boolean }} [options]
 * @returns {{ html: string, text: string }}
 */
export function projectSection(projectId, events, { lead = false } = {}) {
  const info = projectInfo(projectId);
  const source = events.map((event) => event.source).find(Boolean);
  // One release article per project per run, so the first event that names one speaks for all.
  const article = events.map((event) => event.article).find(Boolean);
  const html = (lead ? leadHtml : compactHtml)(info, events, article, source);
  return { html, text: sectionText(info, events, article, source) };
}

const indexRow = (index, [id, events]) => {
  const number = String(index + 1).padStart(2, '0');
  return `<table ${TABLE} width="100%" class="bd-hair" style="border-top:1px solid ${LIGHT.hairline}"><tr>`
    + `<td class="stack" valign="top" style="padding:12px 0"><table ${TABLE}><tr>`
    + `<td class="tx-action" width="36" valign="top" style="width:36px;font-family:${FONTS.mono};font-size:13px;line-height:25px;color:${LIGHT.action}">${number}</td>`
    + `<td class="tx" valign="top" style="${type.body};color:${LIGHT.text}">${escapeHtml(projectInfo(id).name)}</td></tr></table></td>`
    + `<td class="stack stack-indent tx-muted" align="right" valign="top" style="padding:15px 0 12px;font-family:${FONTS.mono};font-size:10px;line-height:16px;text-transform:uppercase;color:${LIGHT.muted}">${escapeHtml(kindOf(events))}</td></tr></table>`;
};

/** "This issue": one row per project. Only for two or more projects. */
export function indexHtml(groups) {
  return `<table ${TABLE} width="100%"><tr><td style="padding:26px 0 0">${eyebrow('This issue')}${groups.map((group, i) => indexRow(i, group)).join('')}${hairline()}</td></tr></table>`;
}

/** A short note from Bailey above the stories; `note` is plain text and is escaped here. */
export function noteHtml(note) {
  return `<table ${TABLE} width="100%"><tr><td style="padding:26px 0 0">${eyebrow('From Bailey')}${paragraph(note, 0)}</td></tr></table>`;
}

const signOff = () => `<table ${TABLE} width="100%"><tr><td style="padding:4px 0 0">`
  + `<p class="tx" style="margin:0 0 2px;${type.body};font-style:italic;color:${LIGHT.text}">Thanks for reading.</p>`
  + `<p class="tx" style="margin:0;font-family:${FONTS.display};font-size:17px;line-height:1.4;font-weight:600;color:${LIGHT.text}">Bailey</p></td></tr></table>`;

const OPTIONAL = [
  'PREHEADER', 'ISSUE_DATE', 'READ_TIME', 'NOTE_HTML', 'INDEX_HTML', 'ADDRESS_HTML', 'ADDRESS_TEXT',
].map((key) => ({ key, type: 'string', fallback_value: '' }));

export const updateTemplate = {
  alias: 'newsletter-update',
  // Broadcasts take html and text only, so this one is never published to Resend.
  resend: false,
  name: 'Newsletter: project update (broadcast)',
  subject: '{{{SUBJECT}}}',
  // ITEMS_HTML and ITEMS_TEXT hold the stories (projectSection). The optional keys are built
  // by updateVariables; an absent one renders as nothing.
  variables: [
    { key: 'SUBJECT', type: 'string' },
    { key: 'ITEMS_HTML', type: 'string' },
    { key: 'ITEMS_TEXT', type: 'string' },
    ...OPTIONAL,
  ],
  html: page({
    title: '{{{SUBJECT}}}',
    preheaderText: '{{{PREHEADER}}}',
    body: masthead({ date: '{{{ISSUE_DATE}}}', dateNote: '{{{READ_TIME}}}' })
      + '{{{NOTE_HTML}}}{{{INDEX_HTML}}}{{{ITEMS_HTML}}}'
      + signOff()
      + footer('broadcast', { reason: REASON, address: '{{{ADDRESS_HTML}}}' }),
  }),
  text: [
    '{{{PREHEADER}}}',
    '',
    'New on bailey-forbes.com:',
    '',
    '{{{ITEMS_TEXT}}}',
    'Thanks for reading.',
    'Bailey',
    '',
    'You get this because you confirmed a subscription at bailey-forbes.com.',
    `Change which projects you get by signing up again with the site's topic filter: ${FORM_URL}`,
    'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}',
    '{{{ADDRESS_TEXT}}}',
  ].join('\n'),
};

/** Keys of `updateVariables` that hold markup the caller already built and escaped. */
export const UPDATE_RAW_HTML = ['ITEMS_HTML', 'NOTE_HTML', 'INDEX_HTML', 'ADDRESS_HTML'];

/** "7 DEC 2026" for a date, in UTC. */
export const issueDate = (date) => `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').replace(/[{}]/g, '').trim().slice(0, max);

/** The postal address as lines of plain text, at most `ADDRESS_MAX` characters; none when it is unset. */
const addressLines = (address) => clean(String(address ?? '').replace(/\r\n?/g, '\n'), ADDRESS_MAX).split('\n').map((line) => line.trim()).filter(Boolean);

/** Whole minutes to read `text`, or '' when it takes under two: "1 MIN READ" is never shown. */
function readTime(text) {
  const words = text.replace(/https?:\/\/\S+/g, ' ').split(/\s+/).filter(Boolean).length;
  const seconds = (words / WORDS_PER_MINUTE) * SECONDS_PER_MINUTE;
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  return minutes >= MIN_READ_MINUTES ? `${minutes} MIN READ` : '';
}

function preheaderOf(groups) {
  const events = groups.flatMap(([, items]) => items);
  const text = events.length === 1 && events[0].summary
    ? events[0].summary
    : `What changed in ${projectList(groups.map(([id]) => id))}, and where to read more.`;
  const flat = clean(text.replace(/\s+/g, ' '), PREHEADER_MAX + 1);
  return flat.length > PREHEADER_MAX ? `${flat.slice(0, PREHEADER_MAX - 1).trimEnd()}…` : flat;
}

/**
 * The variables the update template fills in, given its projects as [id, events] pairs
 * (the first is the lead story). The caller supplies the subject; `note` and `address` are
 * plain text and are escaped here; `date` defaults to today.
 *
 * @param {[string, object[]][]} groups
 * @param {{ subject: string, note?: string, address?: string, date?: Date }} options
 */
export function updateVariables(groups, { subject, note, address, date = new Date() }) {
  const sections = groups.map(([id, events], i) => projectSection(id, events, { lead: i === 0 }));
  const noteText = clean(String(note ?? '').replace(/\s+/g, ' '), NOTE_MAX);
  const lines = addressLines(address);
  const indexText = groups.length > 1
    ? `This issue:\n${groups.map(([id, events], i) => `${i + 1}. ${projectInfo(id).name} (${kindOf(events)})`).join('\n')}\n\n`
    : '';
  const itemsText = (noteText ? `From Bailey:\n${noteText}\n\n` : '') + indexText + sections.map((section) => section.text).join('\n');
  return {
    SUBJECT: subject,
    PREHEADER: preheaderOf(groups),
    ISSUE_DATE: issueDate(date),
    READ_TIME: readTime(itemsText),
    NOTE_HTML: noteText ? noteHtml(noteText) : '',
    INDEX_HTML: groups.length > 1 ? indexHtml(groups) : '',
    ITEMS_HTML: sections.map((section, i) => (i === 0 ? '' : hairline()) + section.html).join(''),
    ITEMS_TEXT: itemsText,
    ADDRESS_HTML: lines.map(escapeHtml).join('<br>'),
    ADDRESS_TEXT: lines.join('\n'),
  };
}
