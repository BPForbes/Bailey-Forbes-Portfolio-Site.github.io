/**
 * Design constants for the newsletter's emails. Constants only: no markup lives here.
 *
 * The values mirror the site's tokens (css/styles.css `:root`, DESIGN.md Part B). Email
 * clients cannot read CSS variables, so each value is written out. Where a value differs
 * from the site on purpose, DESIGN.md Part B's email notes say why. `tools/contrast.py`
 * checks every text pair below in both themes.
 */

/** Light is the default; dark applies under `prefers-color-scheme: dark`. */
export const LIGHT = {
  ground: '#ffffff',
  card: '#ffffff',
  text: '#10151c',
  muted: '#323b48',
  hairline: '#dde2e8',
  action: '#0b57c9',
  label: '#323b48',
  button: '#10151c',
  buttonText: '#ffffff',
};

export const DARK = {
  ground: '#0e1217',
  card: '#0e1217',
  text: '#f2f5f8',
  muted: '#cfd7e1',
  hairline: '#2b333e',
  action: '#8ab6ff',
  label: '#cfd7e1',
  button: '#f2f5f8',
  buttonText: '#10151c',
};

/**
 * Code: the surface it sits on, one colour for each kind of word (scripts/lib/newsletter-code.mjs
 * names the kinds), and the two surfaces of a changed line. The `--code-*` tokens in
 * css/styles.css are the same colours; tests/newsletter-render.test.mjs compares them.
 */
export const CODE_LIGHT = {
  surface: '#f3f5f7',
  added: '#dcf3e4',
  removed: '#fbe3e1',
  keyword: '#7a2fa8',
  string: '#1a6338',
  number: '#8f3b00',
  comment: '#4b5563',
  name: '#0a4cb0',
};

export const CODE_DARK = {
  surface: '#161b22',
  added: '#12301f',
  removed: '#3b1a1a',
  keyword: '#d3a8f5',
  string: '#8fdcae',
  number: '#ffb68a',
  comment: '#b3bdca',
  name: '#9cc3ff',
};

/**
 * Single-quoted names: these go inside `style="..."` attributes, where a double quote would end the attribute.
 * Archivo is the site's own font; a mail app that blocks web fonts shows the next one.
 */
export const FONTS = {
  display: '\'Archivo\',\'Helvetica Neue\',Helvetica,Arial,sans-serif',
  body: '\'Archivo\',\'Helvetica Neue\',Helvetica,Arial,sans-serif',
  mono: 'ui-monospace,\'SFMono-Regular\',Menlo,Consolas,\'Courier New\',monospace',
};

/** The site's own font file. An enhancement only. */
export const FONT_URL = 'https://bailey-forbes.com/fonts/archivo-latin.woff2';

/** `--radius-sm` in css/styles.css. */
export const RADIUS = '6px';

export const SIZES = {
  cardWidth: 600,
  cardPadding: '24px 24px 24px',
  cardPaddingNarrow: '12px 8px 16px',
  narrowBreakpoint: 620,
  body: '16px',
  bodyLine: '1.6',
  small: '14px',
  smallLine: '1.6',
  tapTarget: 44,
  markSize: 40,
  markGap: 12,
  rule: '2px',
};

/** The dark-theme mark (the original asset) and the light-theme mark, the default. */
export const MARK_URL = 'https://bailey-forbes.com/images/email/bf-mark.png';
export const MARK_URL_LIGHT = 'https://bailey-forbes.com/images/email/bf-mark-light.png';

/** The site's footer links (src/site.ts, src/routes.ts). */
export const SITE_LINKS = [
  { label: 'Portfolio', href: 'https://bailey-forbes.com/home/' },
  { label: 'GitHub', href: 'https://github.com/BPForbes' },
  { label: 'Contact', href: 'https://bailey-forbes.com/home/#contact' },
];

/** Where a reader changes which projects they get: the site's sign-up form. */
export const FORM_URL = 'https://bailey-forbes.com/home/#newsletter-form';

/** What "UPDATES" says when a caller names no projects. The confirm and welcome emails fall back to it. */
export const ALL_PROJECTS_UPDATES = 'releases of every one of Bailey Forbes\'s projects';
