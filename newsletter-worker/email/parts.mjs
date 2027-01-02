/**
 * Building blocks for the newsletter's emails: pure functions that return HTML text.
 *
 * Email clients differ widely, so every part is a table with its styles inlined, no
 * flexbox, grid or CSS variables, and no SVG or background images. The only `<style>`
 * block carries what inline styles cannot: the dark palette and the narrow-screen
 * rules, as classes named in `documentHead`. Text passed in is plain text and is
 * escaped here; a `{{{PLACEHOLDER}}}` passes through escaping unchanged.
 */
import { escapeHtml } from './escape.mjs';
import { CODE_DARK, DARK, FONTS, FONT_URL, LIGHT, MARK_URL, MARK_URL_LIGHT, RADIUS, SITE_LINKS, SIZES, FORM_URL } from './tokens.mjs';

export { escapeHtml };

export const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const PREHEADER_PADDING = '&zwnj;&nbsp;'.repeat(60);
const TONES = ['action', 'label', 'muted'];
const FOOTER_VARIANTS = ['transactional', 'broadcast'];

const darkRules = () => [
  `.bg-ground{background-color:${DARK.ground} !important}`,
  `.bg-card{background-color:${DARK.card} !important}`,
  `.tx{color:${DARK.text} !important}`,
  `.tx-muted{color:${DARK.muted} !important}`,
  `.tx-action{color:${DARK.action} !important}`,
  `.tx-label{color:${DARK.label} !important}`,
  `.bg-button{background-color:${DARK.button} !important}`,
  `.tx-on-button{color:${DARK.buttonText} !important}`,
  `.bd-hair{border-color:${DARK.hairline} !important}`,
  `.bg-code{background-color:${CODE_DARK.surface} !important}`,
  `.bg-added{background-color:${CODE_DARK.added} !important}`,
  `.bg-removed{background-color:${CODE_DARK.removed} !important}`,
  ...['keyword', 'string', 'number', 'comment', 'name'].map((kind) => `.tk-${kind}{color:${CODE_DARK[kind]} !important}`),
  '.pic-light{display:none !important;max-height:0 !important;overflow:hidden !important}',
  '.pic-dark{display:inline-block !important;max-height:none !important;overflow:visible !important}',
  '.mark-light{display:none !important;max-height:0 !important;overflow:hidden !important}',
  '.mark-dark{display:block !important;max-height:none !important;overflow:visible !important}',
].join('\n');

const narrowRules = () => [
  '.card-pad{padding:' + SIZES.cardPaddingNarrow + ' !important}',
  '.btn-table{width:100% !important}',
  '.btn-cell a{display:block !important}',
  '.stack{display:block !important;box-sizing:border-box !important;width:100% !important;text-align:left !important}',
  '.stack-indent{padding:0 0 12px 36px !important}',
  '.lead-title{font-size:25px !important}',
].join('\n');

/** Doctype through `</head>`: colour-scheme hints, the site's font (hidden from Outlook, which would fall back to Times), the dark and narrow rules. */
export function documentHead({ title } = {}) {
  return `<!doctype html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
${title ? `<title>${escapeHtml(title)}</title>\n` : ''}<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<!--[if !mso]><!--><style>@font-face{font-family:'Archivo';src:url(${FONT_URL}) format('woff2');font-weight:100 900;font-style:normal}</style><!--<![endif]-->
<style>
@media (prefers-color-scheme: dark){
${darkRules()}
}
@media (max-width:${SIZES.narrowBreakpoint}px){
${narrowRules()}
}
</style>
</head>`;
}

/** Hidden text some clients show beside the subject; the padding stops body text leaking into it. */
export function preheader(text) {
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${LIGHT.ground}">${escapeHtml(text)}${PREHEADER_PADDING}</div>`;
}

/** A small line above the card. It never offers "view in browser": these emails are not hosted. */
export function utilityRow(text) {
  return `<table ${TABLE} width="100%"><tr><td class="tx-muted" align="center" style="padding:0 0 12px;font-family:${FONTS.body};font-size:14px;line-height:1.5;color:${LIGHT.muted}">${escapeHtml(text)}</td></tr></table>`;
}

/** `color` is the alt-text colour shown when images are blocked; it must hold 4.5:1 on the surface the mark sits on. */
const markStyle = (color) => `border:0;outline:none;width:${SIZES.markSize}px;height:${SIZES.markSize}px;font:700 16px/${SIZES.markSize}px ${FONTS.display};color:${color};text-align:center`;

const markImage = (src, className, display, color) => `<img class="${className}" src="${src}" width="${SIZES.markSize}" height="${SIZES.markSize}" alt="BF" style="${display};${markStyle(color)}">`;

/** Light mark by default; the dark one stays hidden until the dark block shows it. */
const markCell = () => `<td width="${SIZES.markSize}" valign="middle" style="width:${SIZES.markSize}px">`
  + markImage(MARK_URL_LIGHT, 'mark-light', 'display:block', LIGHT.text)
  + markImage(MARK_URL, 'mark-dark', 'display:none;max-height:0;overflow:hidden;mso-hide:all', DARK.text)
  + '</td>';

const lockupCell = (eyebrow) => `<td valign="middle" style="padding-left:${SIZES.markGap}px">`
  + `<div class="tx" style="font-family:${FONTS.display};font-size:17px;line-height:22px;font-weight:600;color:${LIGHT.text}">Bailey Forbes</div>`
  + `<div class="tx-label" style="font-family:${FONTS.body};font-size:14px;line-height:18px;color:${LIGHT.label}">${escapeHtml(eyebrow)}</div></td>`;

const dateCell = (date, dateNote) => `<td class="tx-muted" align="right" valign="middle" style="font-family:${FONTS.body};font-size:14px;line-height:18px;color:${LIGHT.muted}">${escapeHtml(date)}${dateNote ? `<div>${escapeHtml(dateNote)}</div>` : ''}</td>`;

const ruleRow = () => `<table ${TABLE} width="100%"><tr><td height="18" style="height:18px;font-size:1px;line-height:18px">&nbsp;</td></tr>`
  + `<tr><td class="bd-hair" height="1" style="height:1px;font-size:1px;line-height:1px;border-top:1px solid ${LIGHT.hairline}">&nbsp;</td></tr></table>`;

/** The logo lockup, the date when there is one (with a second line under it, `dateNote`), and a hairline. */
export function masthead({ date, dateNote, eyebrow = 'Project updates' } = {}) {
  const lockup = `<table ${TABLE}><tr>${markCell()}${lockupCell(eyebrow)}</tr></table>`;
  return `<table ${TABLE} width="100%"><tr><td valign="middle">${lockup}</td>${date ? dateCell(date, dateNote) : ''}</tr></table>${ruleRow()}`;
}

/** A short label, such as "Update", in semibold. */
export function tag(label, tone = 'muted') {
  if (!TONES.includes(tone)) throw new Error(`Unknown tag tone: ${tone}`);
  return `<span class="tx-${tone}" style="font-family:${FONTS.body};font-size:14px;line-height:20px;font-weight:600;color:${LIGHT[tone]}">${escapeHtml(label)}</span>`;
}

/** A version number set beside a tag. */
export const version = (text) => `<span class="tx-muted" style="font-family:${FONTS.body};font-size:14px;line-height:20px;color:${LIGHT.muted}">${escapeHtml(text)}</span>`;

/** A bulletproof button: the table cell carries the background and the link fills the cell. */
export function button(label, href) {
  const min = SIZES.tapTarget;
  return `<table ${TABLE} class="btn-table"><tr><td class="btn-cell bg-button" bgcolor="${LIGHT.button}" align="center" height="${min}" style="height:${min}px;background-color:${LIGHT.button};border-radius:${RADIUS};mso-padding-alt:0 22px">`
    + `<a class="tx-on-button" style="display:inline-block;box-sizing:border-box;min-height:${min}px;padding:12px 22px;font-family:${FONTS.body};font-size:16px;line-height:20px;font-weight:600;text-decoration:none;color:${LIGHT.buttonText}" href="${escapeHtml(href)}">${escapeHtml(label)}</a></td></tr></table>`;
}

export const anchor = (label, href, size) => `<a class="tx-action" style="font-family:${FONTS.body};font-size:${size};font-weight:600;text-decoration:underline;color:${LIGHT.action}" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;

/** An inline link in the action colour, underlined. */
export const textLink = (label, href) => anchor(label, href, '14px');

/** A one-pixel rule in the hairline colour. */
export function hairline() {
  return `<table ${TABLE} width="100%"><tr><td class="bd-hair" height="1" style="height:1px;font-size:1px;line-height:1px;border-top:1px solid ${LIGHT.hairline}">&nbsp;</td></tr></table>`;
}

/**
 * Label and value pairs in a hairline box: the label small and semibold,
 * the value in body text. Both cells carry `stack`, so on a narrow screen
 * the label sits above its value. Labels and values are plain text and escaped here.
 */
export function labelledRows(rows) {
  const row = ([label, value], index) => {
    const gap = index === 0 ? '0' : '10px';
    return `<tr><td class="stack tx-label" valign="top" width="112" style="width:112px;padding:${gap} 12px 0 0;font-family:${FONTS.body};font-size:14px;line-height:22px;font-weight:600;color:${LIGHT.label}">${escapeHtml(label)}</td>`
      + `<td class="stack tx" valign="top" style="padding:${gap} 0 0;font-family:${FONTS.body};font-size:15px;line-height:22px;color:${LIGHT.text}">${escapeHtml(value)}</td></tr>`;
  };
  return `<table ${TABLE} width="100%" class="bd-hair" style="border:1px solid ${LIGHT.hairline};border-radius:${RADIUS}"><tr><td style="padding:12px 16px">`
    + `<table ${TABLE} width="100%">${rows.map(row).join('')}</table></td></tr></table>`;
}

const footerLine = (html) => `<p class="tx-muted" style="margin:0 0 8px;font-family:${FONTS.body};font-size:${SIZES.small};line-height:${SIZES.smallLine};color:${LIGHT.muted}">${html}</p>`;

const siteLinks = () => footerLine(SITE_LINKS.map((link) => anchor(link.label, link.href, SIZES.small)).join(' &middot; '));

const broadcastLinks = (manageLabel) => footerLine(`${anchor(manageLabel, FORM_URL, SIZES.small)} &middot; ${anchor('Unsubscribe', '{{{RESEND_UNSUBSCRIBE_URL}}}', SIZES.small)}`);

/**
 * The closing block: a hairline, then the links and the reason the reader got the email.
 * `transactional` has no address and no unsubscribe; `broadcast` has the manage and
 * unsubscribe links and, when given, the sender's address (escaped here).
 */
export function footer(variant, { reason, manageLabel = 'Change which projects you get', address } = {}) {
  if (!FOOTER_VARIANTS.includes(variant)) throw new Error(`Unknown footer variant: ${variant}`);
  if (!reason) throw new Error('footer() needs a reason: say why the reader got this email.');
  const lines = [siteLinks(), footerLine(escapeHtml(reason))];
  if (variant === 'broadcast') lines.push(broadcastLinks(manageLabel));
  if (variant === 'broadcast' && address) lines.push(footerLine(escapeHtml(address)));
  return `<table ${TABLE} width="100%"><tr><td style="padding-top:20px">${hairline()}</td></tr><tr><td style="padding-top:16px">${lines.join('')}</td></tr></table>`;
}

const groundOpen = (utility) => `<table ${TABLE} width="100%" class="bg-ground" bgcolor="${LIGHT.ground}" style="background-color:${LIGHT.ground}"><tr><td align="center" style="padding:24px 12px">`
  + `${utility ? utilityRow(utility) : ''}<!--[if mso]><table ${TABLE} width="${SIZES.cardWidth}" align="center"><tr><td><![endif]-->`;

const cardOpen = () => `<table ${TABLE} width="100%" class="bg-card" bgcolor="${LIGHT.card}" style="max-width:${SIZES.cardWidth}px;background-color:${LIGHT.card}"><tr><td class="card-pad" style="padding:${SIZES.cardPadding};font-family:${FONTS.body};font-size:${SIZES.body};line-height:${SIZES.bodyLine};color:${LIGHT.text}">`;

const groundClose = () => '<!--[if mso]></td></tr></table><![endif]--></td></tr></table>';

/** A whole document: head, preheader, the ground, the 600px card holding `body`. */
export function page({ title, preheaderText, utility, body }) {
  return `${documentHead({ title })}\n<body class="bg-ground tx" style="margin:0;padding:0;background-color:${LIGHT.ground};color:${LIGHT.text}">\n${preheaderText ? `${preheader(preheaderText)}\n` : ''}${groundOpen(utility)}${cardOpen()}${body}</td></tr></table>${groundClose()}\n</body></html>`;
}
