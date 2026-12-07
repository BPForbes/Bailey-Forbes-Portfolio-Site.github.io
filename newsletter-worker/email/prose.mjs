/**
 * The text blocks the three transactional emails share: heading, paragraphs, a printed
 * URL, and the plain-text footer that mirrors `footer('transactional')`. Same rules as
 * `parts.mjs`: inline styles, `class` hooks for the dark palette, placeholders pass through.
 */
import { escapeHtml, footer, masthead } from './parts.mjs';
import { FONTS, LIGHT, SITE_LINKS, SIZES } from './tokens.mjs';

const SPACING_ABOVE_HEADING = 28;

/** The email's one h1, in the display face. */
export const heading = (text) => `<h1 class="tx" style="margin:${SPACING_ABOVE_HEADING}px 0 16px;font-family:${FONTS.display};font-size:28px;line-height:1.2;font-weight:600;color:${LIGHT.text}">${escapeHtml(text)}</h1>`;

/** A body paragraph. `html` is markup the caller built from escaped text and placeholders. */
export const paragraph = (html, extra = '') => `<p class="tx" style="margin:0 0 16px;font-family:${FONTS.body};font-size:${SIZES.body};line-height:${SIZES.bodyLine};color:${LIGHT.text};${extra}">${html}</p>`;

/** A quieter line under the main content. */
export const mutedLine = (text) => `<p class="tx-muted" style="margin:16px 0 0;font-family:${FONTS.body};font-size:${SIZES.small};line-height:${SIZES.smallLine};color:${LIGHT.muted}">${escapeHtml(text)}</p>`;

/** A URL printed in full, for readers whose client hides the button. */
export const urlLine = (placeholder) => `<p class="tx-muted" style="margin:12px 0 0;font-family:${FONTS.mono};font-size:12px;line-height:1.5;color:${LIGHT.muted};word-break:break-all;overflow-wrap:anywhere">${escapeHtml(placeholder)}</p>`;

/** A link inside a sentence, at the sentence's own size. */
export const inlineLink = (label, href) => `<a class="tx-action" style="color:${LIGHT.action};font-weight:600;text-decoration:underline" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;

/** The masthead, then the h1: the top of every transactional email. */
export const opening = (title) => `${masthead()}${heading(title)}`;

/** The transactional footer in HTML. */
export const closing = (reason) => footer('transactional', { reason });

/** The same footer as plain text: the site links, then the reason. */
export const textFooter = (reason) => [...SITE_LINKS.map((link) => `${link.label}: ${link.href}`), '', reason].join('\n');
