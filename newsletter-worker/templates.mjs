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

/** @typedef {{ key: string, type: 'string', fallback_value?: string }} Variable */
/** @typedef {{ alias: string, name: string, subject: string, html: string, text: string, variables: Variable[], resend: boolean }} Template */

/** @type {Record<string, Template>} */
export const TEMPLATES = {
  confirm: {
    alias: 'newsletter-confirm',
    resend: true,
    name: 'Newsletter: confirm subscription',
    subject: 'Confirm your subscription to Bailey Forbes project updates',
    variables: [{ key: 'CONFIRM_URL', type: 'string' }],
    html: shell(
      'Confirm your subscription',
      `<p style="${style.text}">Someone, hopefully you, asked to get emails from bailey-forbes.com when one of Bailey Forbes's projects ships a major release or promotes its development branch.</p>
<p style="${style.text}"><a style="${style.button}" href="{{{CONFIRM_URL}}}">Confirm subscription</a></p>
<p style="${style.text}">The link works for 48 hours.</p>`,
      'If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.',
    ),
    text: [
      'Someone, hopefully you, asked to get emails from bailey-forbes.com when one of Bailey Forbes\'s projects ships a major release or promotes its development branch.',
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
    variables: [],
    html: shell(
      'You are subscribed',
      `<p style="${style.text}">Thanks for confirming. You will get an email from ${SITE} when one of Bailey Forbes's projects is promoted to its main branch or ships a new major version.</p>`,
      'Every update has a link to unsubscribe.',
    ),
    text: [
      'Thanks for confirming. You will get an email from bailey-forbes.com when one of Bailey Forbes\'s projects is promoted to its main branch or ships a new major version.',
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
    variables: [
      { key: 'SUBJECT', type: 'string' },
      { key: 'ITEMS_HTML', type: 'string' },
      { key: 'ITEMS_TEXT', type: 'string' },
    ],
    html: shell(
      'New on bailey-forbes.com',
      '<ul style="' + style.text + ';padding-left:20px">{{{ITEMS_HTML}}}</ul>',
      `You get this because you confirmed a subscription at ${SITE}. <a style="${style.link}" href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe</a>`,
    ),
    text: [
      'New on bailey-forbes.com:',
      '',
      '{{{ITEMS_TEXT}}}',
      'You get this because you confirmed a subscription at bailey-forbes.com.',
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

/** The keys a caller must supply: declared, with no fallback. */
export const requiredKeys = (template) => template.variables.filter((item) => item.fallback_value === undefined).map((item) => item.key);
