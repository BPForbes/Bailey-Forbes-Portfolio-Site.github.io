/**
 * The newsletter's email templates, written once here.
 *
 * Each template uses Resend's variable syntax, {{{NAME}}}, so the same source can be
 * published to Resend as a template (`scripts/newsletter-templates.mjs`) and then edited
 * in Resend's dashboard without a code change. Until those templates are published and
 * `NEWSLETTER_RESEND_TEMPLATES` is "on", the Worker renders these copies itself.
 *
 * Broadcasts cannot use Resend templates (the create-broadcast API takes html and text
 * only), so the update template is always rendered here. `{{{RESEND_UNSUBSCRIBE_URL}}}`
 * is left in place for Resend to fill in per reader.
 */

const style = {
  body: 'margin:0;padding:24px 12px;background:#f4f5f7;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2328',
  card: 'max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px 28px 20px',
  heading: 'margin:0 0 12px;font-size:20px;line-height:1.3',
  text: 'margin:0 0 14px;font-size:16px;line-height:1.6',
  button: 'display:inline-block;padding:12px 20px;border-radius:8px;background:#1f2328;color:#ffffff;text-decoration:none;font-weight:600',
  foot: 'margin:20px 0 0;padding-top:14px;border-top:1px solid #d8dee4;font-size:13px;line-height:1.5;color:#59636e',
  link: 'color:#0969da',
};

const shell = (heading, inner, foot) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="${style.body}"><div style="${style.card}">
<h1 style="${style.heading}">${heading}</h1>
${inner}
<p style="${style.foot}">${foot}</p>
</div></body></html>`;

const SITE = '<a style="' + style.link + '" href="https://bailey-forbes.com/home/">bailey-forbes.com</a>';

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

/** The site's sign-up form. Signing up again there with another choice replaces the old one. */
const FORM = 'https://bailey-forbes.com/home/#newsletter-form';

/** What kind of change an event is, in a word or two, for the email. */
export const KIND_LABELS = { promotion: 'Released to main', major: 'New major version', marked: 'Update' };

/** @typedef {{ key: string, type: 'string', fallback_value?: string }} Variable */
/** @typedef {{ alias: string, name: string, subject: string, html: string, text: string, variables: Variable[], resend: boolean }} Template */

/** @type {Record<string, Template>} */
export const TEMPLATES = {
  confirm: {
    alias: 'newsletter-confirm',
    resend: true,
    name: 'Newsletter: confirm subscription',
    subject: 'Confirm your subscription to Bailey Forbes project updates',
    variables: [
      { key: 'CONFIRM_URL', type: 'string' },
      { key: 'PROJECTS', type: 'string', fallback_value: 'every one of Bailey Forbes\'s projects' },
    ],
    html: shell(
      'Confirm your subscription',
      `<p style="${style.text}">Someone, hopefully you, asked to get emails from bailey-forbes.com about releases of {{{PROJECTS}}}.</p>
<p style="${style.text}"><a style="${style.button}" href="{{{CONFIRM_URL}}}">Confirm subscription</a></p>
<p style="${style.text}">The link works for 48 hours.</p>`,
      'If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.',
    ),
    text: [
      'Someone, hopefully you, asked to get emails from bailey-forbes.com about releases of {{{PROJECTS}}}.',
      '',
      'Confirm within 48 hours: {{{CONFIRM_URL}}}',
      '',
      'If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.',
    ].join('\n'),
  },

  welcome: {
    alias: 'newsletter-welcome',
    resend: true,
    name: 'Newsletter: welcome',
    subject: 'You are subscribed to Bailey Forbes project updates',
    variables: [
      { key: 'PREFERENCES_URL', type: 'string' },
      { key: 'PROJECTS', type: 'string', fallback_value: 'every one of Bailey Forbes\'s projects' },
    ],
    html: shell(
      'You are subscribed',
      `<p style="${style.text}">Thanks for confirming. You will get an email from ${SITE} about releases of {{{PROJECTS}}}: a new version on its main branch, or an update marked for the newsletter.</p>
<p style="${style.text}"><a style="${style.button}" href="{{{PREFERENCES_URL}}}">Change what you get</a></p>
<p style="${style.text}">That link opens the site's topic filter, where you can narrow the emails to the projects you care about or remove your address. It works for 30 days.</p>`,
      'Every update has a link to unsubscribe.',
    ),
    text: [
      'Thanks for confirming. You will get an email from bailey-forbes.com about releases of {{{PROJECTS}}}: a new version on its main branch, or an update marked for the newsletter.',
      '',
      'Change what you get, or remove your address, with the site\'s topic filter (the link works for 30 days): {{{PREFERENCES_URL}}}',
      '',
      'Every update has a link to unsubscribe.',
    ].join('\n'),
  },

  message: {
    alias: 'newsletter-message',
    resend: true,
    name: 'Newsletter: plain message',
    subject: 'Message from bailey-forbes.com',
    variables: [
      { key: 'HEADING', type: 'string', fallback_value: 'A message from bailey-forbes.com' },
      { key: 'MESSAGE', type: 'string' },
    ],
    html: shell(
      '{{{HEADING}}}',
      `<p style="${style.text}">{{{MESSAGE}}}</p>`,
      `Sent from ${SITE}.`,
    ),
    text: ['{{{HEADING}}}', '', '{{{MESSAGE}}}', '', 'Sent from bailey-forbes.com.'].join('\n'),
  },

  update: {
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
      `You get this because you confirmed a subscription at ${SITE}. <a style="${style.link}" href="${FORM}">Change which projects you get</a> by signing up again with the site's topic filter. <a style="${style.link}" href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe</a>`,
    ),
    text: [
      'New on bailey-forbes.com:',
      '',
      '{{{ITEMS_TEXT}}}',
      'You get this because you confirmed a subscription at bailey-forbes.com.',
      `Change which projects you get by signing up again with the site's topic filter: ${FORM}`,
      'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}',
    ].join('\n'),
  },
};

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

/**
 * Fill a template's variables. Values are escaped in HTML unless their key is listed
 * in `rawHtml` (already-built markup). Unknown placeholders, such as Resend's
 * unsubscribe URL, are left for Resend.
 */
export function render(template, variables = {}, { rawHtml = [] } = {}) {
  const value = (key) => {
    if (Object.hasOwn(variables, key)) return String(variables[key]);
    const declared = template.variables.find((item) => item.key === key);
    return declared?.fallback_value;
  };
  const fill = (source, html) => source.replace(/\{\{\{([A-Z0-9_]+)\}\}\}/g, (match, key) => {
    const found = value(key);
    if (found === undefined) return match;
    return html && !rawHtml.includes(key) ? escapeHtml(found) : found;
  });
  return { subject: fill(template.subject, false), html: fill(template.html, true), text: fill(template.text, false) };
}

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

/** The keys a caller must supply: declared, with no fallback. */
export const requiredKeys = (template) => template.variables.filter((item) => item.fallback_value === undefined).map((item) => item.key);
