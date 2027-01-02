/**
 * A project's newsletter file as an email: the checks its HTML must pass, and the
 * broadcast content made from it.
 *
 * The sync (scripts/lib/newsletter-file.mjs) turns the file into `{ subject, html, text }`,
 * content only, in the newsletter standard's styles. This module puts it in the frame every
 * email shares. The sync runs these checks before it plans an email and the Worker runs
 * them again before it sends one, so both use this one copy.
 */
import { escapeHtml } from './escape.mjs';
import { FONTS, FORM_URL, LIGHT } from './tokens.mjs';
import { anchor } from './parts.mjs';
import { TEMPLATES, UPDATE_RAW_HTML, render } from '../templates.mjs';
import { addressLines, clean, issueDate } from './update.mjs';

/** Gmail cuts an email off at about 102 KB, which would hide the unsubscribe link; the design and footer need the rest. */
export const FILE_MAX_BYTES = 90000;
const TEXT_MAX = 100000;
export const SUBJECT_MAX = 200;
const PREHEADER_MAX = 110;

const UNSUBSCRIBE = '{{{RESEND_UNSUBSCRIBE_URL}}}';
const REASON = 'You get this because you confirmed a subscription at bailey-forbes.com.';
const BLOCKED_TAG = /<\s*\/?\s*(script|iframe|frame|frameset|object|embed|applet|form|input|button|select|textarea|base|link|svg|math|portal|template)\b/i;
const TAG = /<[a-z][^\s/>]*((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const LINK = /^(?:https:\/\/|mailto:|tel:|#)/i;
const LINK_ATTRIBUTES = new Set(['href', 'xlink:href', 'cite', 'longdesc', 'action', 'formaction', 'ping']);
const SOURCE_ATTRIBUTES = new Set(['src', 'background', 'poster', 'data']);

const bytes = (text) => new TextEncoder().encode(text).length;

function attributeProblem(name, value) {
  const key = name.toLowerCase();
  const target = value.trim();
  if (key.startsWith('on')) return `it has a script attribute (${key})`;
  if (key === 'srcset') return 'it has a srcset; give the picture one https src';
  if (LINK_ATTRIBUTES.has(key) && !LINK.test(target)) return `a link must start with https://, mailto:, tel: or # (found "${target.slice(0, 80)}")`;
  if (SOURCE_ATTRIBUTES.has(key) && !/^https:\/\//i.test(target)) return `a picture must start with https:// (found "${target.slice(0, 80)}")`;
  if (key === 'http-equiv' && /refresh|set-cookie/i.test(target)) return 'it has a meta refresh';
  return undefined;
}

function styleProblem(html) {
  if (/@import/i.test(html)) return 'its CSS uses @import; put the rules in the file';
  for (const [, , target] of html.matchAll(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi)) {
    if (!/^https:\/\//i.test(target.trim())) return `a CSS url() must start with https:// (found "${target.slice(0, 80)}")`;
  }
  return undefined;
}

/** Why this HTML cannot be emailed, in words for the file's author, or undefined. */
export function htmlProblem(html) {
  if (typeof html !== 'string' || !html.trim()) return 'it is empty';
  if (bytes(html) > FILE_MAX_BYTES) return `it is over ${FILE_MAX_BYTES / 1000} KB, and Gmail would cut it off`;
  const blocked = BLOCKED_TAG.exec(html);
  if (blocked) return `it has a <${blocked[1].toLowerCase()}> tag, which email does not allow; use HTML and CSS only`;
  const placeholder = /\{\{\{([^}]*)/.exec(html);
  if (placeholder) return `it has the placeholder {{{${placeholder[1].slice(0, 40)}}}}, which nothing fills in`;
  for (const [, attributes] of html.matchAll(TAG)) {
    for (const [, name, double, single, bare] of attributes.matchAll(ATTRIBUTE)) {
      const problem = attributeProblem(name, double ?? single ?? bare ?? '');
      if (problem) return problem;
    }
  }
  return styleProblem(html);
}

/** An event's `file`, checked: undefined when absent, null when present but wrong. */
export function validFile(raw) {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object') return null;
  const { subject, html, text } = raw;
  if (typeof subject !== 'string' || !subject.trim() || subject.length > SUBJECT_MAX || /[\u0000-\u001f\u007f{}]/.test(subject)) return null;
  if (typeof text !== 'string' || !text.trim() || text.length > TEXT_MAX || /\{\{\{/.test(text)) return null;
  if (htmlProblem(html)) return null;
  return { subject, html, text };
}

const textFooter = (address) => [REASON, `Change which projects you get: ${FORM_URL}`, `Unsubscribe: ${UNSUBSCRIBE}`, ...addressLines(address)].join('\n');

/** The link to the newsletter's own page, where code previews and definitions open. */
const webLink = (article) => `<p style="margin:0 0 20px;font-family:${FONTS.body};font-size:14px;line-height:1.5;color:${LIGHT.muted}">${anchor('Read on the web', article, '14px')}</p>`;

/** Broadcast content for a checked file: `{ subject, html, text }`. `article` is its page on the site. */
export function fileBody({ subject, html, text }, { address, article, date = new Date() } = {}) {
  const opening = text.startsWith(subject) ? text.slice(subject.length) : text;
  const rendered = render(TEMPLATES.update, {
    SUBJECT: subject,
    PREHEADER: clean(opening.replace(/\s+/g, ' '), PREHEADER_MAX),
    ISSUE_DATE: issueDate(date),
    ITEMS_HTML: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:24px 0 16px">${article ? webLink(article) : ''}${html}</td></tr></table>`,
    ITEMS_TEXT: '',
    ADDRESS_HTML: addressLines(address).map(escapeHtml).join('<br>'),
  }, { rawHtml: UPDATE_RAW_HTML });
  return { subject, html: rendered.html, text: `${article ? `Read on the web: ${article}\n\n` : ''}${text.trim()}\n\n${textFooter(address)}` };
}
