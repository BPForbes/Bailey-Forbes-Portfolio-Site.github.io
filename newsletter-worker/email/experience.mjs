/**
 * The experience-update broadcast: one story per change to the Experience section of
 * home/index.html (a role added, a role updated, the figures). Built from the same
 * parts and tokens as the project update, so it looks like the same newsletter.
 * Broadcasts take html and text only, so this is not a Resend-hosted template.
 *
 * Every string arrives as plain text from the Worker's validator: braces are stripped
 * here (a `{{{` could otherwise read as a Resend placeholder) and the rest is escaped
 * when the markup is built. The copy states only what the event carries. Paragraphs and
 * list items take their font from the card.
 */
import { FORM_URL, LIGHT, SITE_LINKS } from './tokens.mjs';
import { TABLE, escapeHtml, footer, hairline, masthead, page, tag, textLink } from './parts.mjs';
import { addressLines, clean, issueDate, noteHtml, title as storyTitle } from './update.mjs';

export const RESUME_URL = 'https://bailey-forbes.com/bailey-forbes-resume.pdf';
const NOTE_MAX = 300;
/** Events past this many are listed as one line each, so a long run stays well under the size at which Gmail clips a message. */
const FULL_STORIES = 6;
const FIELD_MAX = 500;
const SUBJECT_MAX = 200;
const PREHEADER_MAX = 110;
const REASON = 'You get this because you confirmed a subscription at bailey-forbes.com and chose to hear about changes to Bailey\'s experience.';
const MANAGE_LABEL = 'Change which updates you get';

/** The label of each event kind, and the sentence under its title. */
const KINDS = {
  'role-added': { label: 'New role', tone: 'label', intro: 'A new role on Bailey\'s experience page.' },
  'role-updated': { label: 'Updated', tone: 'action', intro: 'This role changed on Bailey\'s experience page.' },
  figures: { label: 'Figures', tone: 'muted', intro: 'The figures on Bailey\'s experience page changed.' },
};
const KIND_FALLBACK = KINDS['role-updated'];

const text = (value) => clean(String(value ?? '').replace(/\s+/g, ' '), FIELD_MAX);

const muted = (value) => `<p class="tx-muted" style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${LIGHT.muted}">${escapeHtml(value)}</p>`;

const body = (value) => `<p class="tx" style="margin:0 0 12px;font-size:16px;line-height:1.6;color:${LIGHT.text}">${escapeHtml(value)}</p>`;

const bulletList = (items) => (items.length
  ? `<ul style="margin:0 0 16px;padding-left:20px">${items.map((item) => `<li class="tx" style="margin:0 0 8px;font-size:15px;line-height:1.6;color:${LIGHT.text}">${escapeHtml(item)}</li>`).join('')}</ul>`
  : '');

/** "Org · dates", leaving out whichever is absent. */
const whereAndWhen = (event) => [text(event.org), text(event.when)].filter(Boolean).join(' · ');

const figureLine = (figure) => {
  const label = text(figure.label);
  const to = text(figure.to);
  const from = text(figure.from);
  return from ? `${label}: ${from} → ${to}` : `${label}: ${to}`;
};

/** What a role-updated event says changed: the changed fields as they read now, then the bullets to show. */
function changeLines(event) {
  const flags = event.changes ?? {};
  return [
    ...(flags.title ? [`Title: ${text(event.title)}`] : []),
    ...(flags.org && event.org ? [`Organization: ${text(event.org)}`] : []),
    ...(flags.when && event.when ? [`Dates: ${text(event.when)}`] : []),
  ];
}

/** The lines under a story's title, as plain text; html and text are both made from these. */
function detailLines(event) {
  if (event.kind === 'figures') return (event.figures ?? []).map(figureLine);
  const bullets = (event.bullets ?? []).map(text).filter(Boolean);
  return event.kind === 'role-updated' ? [...changeLines(event), ...bullets] : bullets;
}

function storyHtml(event, index) {
  const kind = KINDS[event.kind] ?? KIND_FALLBACK;
  const place = event.kind === 'figures' ? '' : whereAndWhen(event);
  const inner = `<div style="margin:0 0 12px;line-height:26px">${tag(kind.label, kind.tone)}</div>`
    + storyTitle(text(event.title), event.href, index === 0 ? 28 : 21, index === 0 ? 'lead-title' : 'story-title')
    + (place ? muted(place) : '')
    + body(kind.intro)
    + bulletList(detailLines(event))
    + `<div style="line-height:1.6">${textLink('See it on the site →', event.href)}</div>`;
  return `<table ${TABLE} width="100%"><tr><td style="padding:${index === 0 ? '30px 0 28px' : '24px 0'}">${inner}</td></tr></table>`;
}

const labelOf = (event) => (KINDS[event.kind] ?? KIND_FALLBACK).label;

const linkRow = (event) => `<li class="tx" style="margin:0 0 8px;font-size:15px;line-height:1.6;color:${LIGHT.text}"><a class="tx-action" style="font-weight:600;text-decoration:underline;color:${LIGHT.action}" href="${escapeHtml(event.href)}">${escapeHtml(text(event.title))}</a> <span class="tx-muted" style="color:${LIGHT.muted}">(${escapeHtml(labelOf(event))})</span></li>`;

/** The events past `FULL_STORIES`: a title, its kind and its link, one line each. */
const alsoHtml = (events) => (events.length
  ? `<table ${TABLE} width="100%"><tr><td style="padding:24px 0 8px">${muted('Also changed:')}<ul style="margin:0;padding-left:20px">${events.map(linkRow).join('')}</ul></td></tr></table>`
  : '');

const alsoText = (events) => (events.length
  ? ['Also changed:', ...events.map((event) => `- ${labelOf(event)}: ${text(event.title)}\n  ${event.href}`), ''].join('\n')
  : '');

function storyText(event) {
  const kind = KINDS[event.kind] ?? KIND_FALLBACK;
  const place = event.kind === 'figures' ? '' : whereAndWhen(event);
  return [
    `${kind.label}: ${text(event.title)}`,
    ...(place ? [place] : []),
    kind.intro,
    ...detailLines(event).map((line) => `- ${line}`),
    `See it on the site: ${event.href}`,
    '',
  ].join('\n');
}

const subjectOf = (events) => clean(
  events.length === 1 ? `Experience update: ${text(events[0].title)}` : `Experience updates: ${events.length} changes`,
  SUBJECT_MAX,
);

function preheaderOf(events) {
  const line = events.length === 1 ? text(events[0].title) : `${events.length} changes to Bailey's experience.`;
  return line.length > PREHEADER_MAX ? `${line.slice(0, PREHEADER_MAX - 1).trimEnd()}…` : line;
}

const resumeHtml = () => `<table ${TABLE} width="100%"><tr><td style="padding:0 0 24px">${muted('The résumé PDF was updated too.')}${textLink('Résumé (PDF)', RESUME_URL)}</td></tr></table>`;

/**
 * The experience email for these events, in the order given: the first is the lead
 * story. `note` (a sentence or two from Bailey, at most 300 characters), `address`
 * (the postal address, from NEWSLETTER_POSTAL_ADDRESS) and `date` are optional; an empty
 * note or address leaves its block out. `resume` adds the résumé link.
 *
 * @param {{ kind: string, title: string, href: string, org?: string, when?: string, bullets?: string[], changes?: object, figures?: { label: string, from?: string, to: string }[] }[]} events
 * @param {{ note?: string, address?: string, date?: Date, resume?: boolean }} [options]
 * @returns {{ subject: string, html: string, text: string }}
 */
export function experienceBody(events, { note, address, date = new Date(), resume = false } = {}) {
  const subject = subjectOf(events);
  const noteText = clean(String(note ?? '').replace(/\s+/g, ' '), NOTE_MAX);
  const lines = addressLines(address);
  const stories = events.slice(0, FULL_STORIES);
  const rest = events.slice(FULL_STORIES);
  const html = page({
    title: subject,
    preheaderText: preheaderOf(events),
    body: masthead({ date: issueDate(date), eyebrow: 'Experience updates' })
      + (noteText ? noteHtml(noteText) : '')
      + stories.map((event, i) => (i === 0 ? '' : hairline()) + storyHtml(event, i)).join('')
      + alsoHtml(rest)
      + (resume ? resumeHtml() : '')
      + footer('broadcast', { reason: REASON, manageLabel: MANAGE_LABEL, address: lines.join(', ') }),
  });
  const plainText = [
    preheaderOf(events),
    '',
    ...(noteText ? ['From Bailey:', noteText, ''] : []),
    ...stories.map(storyText),
    ...(rest.length ? [alsoText(rest)] : []),
    ...(resume ? [`The résumé PDF was updated too: ${RESUME_URL}`, ''] : []),
    ...SITE_LINKS.map((link) => `${link.label}: ${link.href}`),
    '',
    REASON,
    `${MANAGE_LABEL}: ${FORM_URL}`,
    'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}',
    ...lines,
  ].join('\n');
  return { subject, html, text: plainText };
}
