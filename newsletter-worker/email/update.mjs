/**
 * The project-update broadcast: its template, the per-project section it is built from,
 * and the project names and kind labels the sections use.
 */
import { escapeHtml } from './escape.mjs';
import { FORM_URL } from './tokens.mjs';
import { shell, style, SITE } from './legacy-shell.mjs';

/**
 * How each portfolio project appears in an update email: its name as the site's
 * project page titles it, that page, and an accent for the section's left border.
 * Its source repository is not here: scripts/project-sources.mjs is the one place
 * that maps projects to repositories, and the sync sends it as each event's
 * `source`. What changed also comes from the event, never from here.
 *
 * @type {Record<string, { name: string, page: string, accent: string }>}
 */
export const PROJECTS = {
  flinstone: { name: 'Flinstone Kernel', page: 'https://bailey-forbes.com/projects/flinstone/', accent: '#bc4c00' },
  keyquorum: { name: 'KeyQuorum', page: 'https://bailey-forbes.com/projects/keyquorum/', accent: '#8250df' },
  qpu: { name: 'QPU', page: 'https://bailey-forbes.com/projects/qpu/', accent: '#0969da' },
  'homework-central': { name: 'Homework Central', page: 'https://bailey-forbes.com/projects/homework-central/', accent: '#1a7f37' },
  emr: { name: 'Electronic medical record', page: 'https://bailey-forbes.com/projects/emr/', accent: '#cf222e' },
  'mitm-lab': { name: 'Extending MiTM via reverse shells', page: 'https://bailey-forbes.com/projects/mitm-lab/', accent: '#59636e' },
};

/** A project id the map does not know: its id as the name, the home page as its link. */
export const projectInfo = (id) => PROJECTS[id] ?? { name: id || 'Bailey Forbes', page: 'https://bailey-forbes.com/home/', accent: '#59636e' };

/** Project names joined for a sentence: "QPU", "KeyQuorum and QPU", "Flinstone Kernel, KeyQuorum and QPU". */
export function projectList(ids) {
  const names = ids.map((id) => projectInfo(id).name);
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** What kind of change an event is, in a word or two, for the email. */
export const KIND_LABELS = { promotion: 'Released to main', major: 'New major version', marked: 'Update' };

export const updateTemplate = {
  alias: 'newsletter-update',
  // Broadcasts take html and text only, so this one is never published to Resend.
  resend: false,
  name: 'Newsletter: project update (broadcast)',
  subject: '{{{SUBJECT}}}',
  // ITEMS_HTML and ITEMS_TEXT hold one section per project (projectSection below).
  variables: [
    { key: 'SUBJECT', type: 'string' },
    { key: 'ITEMS_HTML', type: 'string' },
    { key: 'ITEMS_TEXT', type: 'string' },
  ],
  html: shell(
    'New on bailey-forbes.com',
    '{{{ITEMS_HTML}}}',
    `You get this because you confirmed a subscription at ${SITE}. <a style="${style.link}" href="${FORM_URL}">Change which projects you get</a> by signing up again with the site's topic filter. <a style="${style.link}" href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe</a>`,
  ),
  text: [
    'New on bailey-forbes.com:',
    '',
    '{{{ITEMS_TEXT}}}',
    'You get this because you confirmed a subscription at bailey-forbes.com.',
    `Change which projects you get by signing up again with the site's topic filter: ${FORM_URL}`,
    'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}',
  ].join('\n'),
};

const sectionStyle = {
  box: 'margin:0 0 18px;padding:4px 0 4px 14px;border-left:4px solid',
  name: 'margin:0 0 4px;font-size:17px;line-height:1.4',
  version: 'margin:0 0 8px;font-size:13px;color:#59636e',
  list: 'margin:0 0 8px;padding-left:18px;font-size:15px;line-height:1.55',
  kind: 'font-size:12px;color:#59636e',
  summary: 'display:block;color:#1f2328',
  links: 'margin:0;font-size:13px',
  picture: 'margin:4px 0 12px',
  image: 'display:block;max-width:100%;height:auto;border:1px solid #d8dee4;border-radius:8px',
  button: 'margin:0 0 12px',
};

/** Shown width in the email: the card's inner width at most. */
const PICTURE_WIDTH = 500;

/**
 * One project's section of an update email, as HTML and as text.
 *
 * @param {string} projectId
 * @param {{ title: string, href: string, kind?: string, version?: string, summary?: string, source?: string }[]} events
 * @returns {{ html: string, text: string }}
 */
export function projectSection(projectId, events) {
  const info = projectInfo(projectId);
  const versions = [...new Set(events.map((event) => event.version).filter(Boolean))];
  const source = events.map((event) => event.source).find(Boolean);
  const link = (href, label) => `<a style="${style.link}" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
  const items = events.map((event) => {
    const kind = KIND_LABELS[event.kind] ? ` <span style="${sectionStyle.kind}">${escapeHtml(KIND_LABELS[event.kind])}</span>` : '';
    const summary = event.summary ? `<span style="${sectionStyle.summary}">${escapeHtml(event.summary)}</span>` : '';
    return `<li style="margin-bottom:6px">${link(event.href, event.title)}${kind}${summary}</li>`;
  }).join('');
  const links = [link(info.page, 'Project page'), ...(source ? [link(source, 'Source')] : [])].join(' &middot; ');
  // One release article per project per run, so the first event that names one speaks for all.
  const article = events.map((event) => event.article).find(Boolean);
  const image = events.map((event) => event.image).find(Boolean);
  let picture = '';
  if (image) {
    const width = Math.min(PICTURE_WIDTH, image.width);
    const height = Math.round((image.height * width) / image.width);
    const tag = (src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(image.alt)}" width="${width}" height="${height}" style="${sectionStyle.image}">`;
    const shown = image.still
      // Outlook for Windows shows only a GIF's first frame, so it gets the still picture instead.
      ? `<!--[if mso]>${tag(image.still)}<![endif]--><!--[if !mso]><!-->${tag(image.src)}<!--<![endif]-->`
      : tag(image.src);
    picture = `<p style="${sectionStyle.picture}">${article ? `<a href="${escapeHtml(article)}">${shown}</a>` : shown}</p>`;
  }
  const button = article ? `<p style="${sectionStyle.button}"><a style="${style.button}" href="${escapeHtml(article)}">Read what changed</a></p>` : '';
  const html = `<div style="${sectionStyle.box} ${escapeHtml(info.accent)}">`
    + `<h2 style="${sectionStyle.name}">${link(info.page, info.name)}</h2>`
    + (versions.length ? `<p style="${sectionStyle.version}">Version ${escapeHtml(versions.join(', '))}</p>` : '')
    + picture
    + `<ul style="${sectionStyle.list}">${items}</ul>`
    + button
    + `<p style="${sectionStyle.links}">${links}</p></div>`;
  const text = [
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
  return { html, text };
}
