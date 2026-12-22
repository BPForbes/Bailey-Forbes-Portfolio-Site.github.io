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
  ground: '#ebe3d2',
  card: '#fffaf0',
  text: '#1f1b14',
  muted: '#453d2e',
  hairline: '#d8cfbb',
  action: '#8a4612',
  label: '#3f6b33',
  buttonText: '#fffaf0',
};

export const DARK = {
  ground: '#10120f',
  card: '#181a16',
  text: '#ebe6d8',
  muted: '#c4bdae',
  hairline: '#2c2f28',
  action: '#e0b27a',
  label: '#9dc389',
  buttonText: '#10120f',
};

/** The mark's copper line colour, also the fallback colour of its alt text. */
export const MARK_COPPER = '#c98a4a';

/**
 * Single-quoted names: these go inside `style="..."` attributes, where a double quote would end the attribute.
 * The same stacks as `--font-display`, `--font-body` and `--font-mono`, with email-safe tails.
 */
export const FONTS = {
  display: '\'Fraunces\',\'Iowan Old Style\',\'Palatino Linotype\',Georgia,serif',
  body: '\'Sora\',\'Avenir Next\',\'Segoe UI\',Helvetica,Arial,sans-serif',
  mono: '\'IBM Plex Mono\',\'SFMono-Regular\',ui-monospace,Menlo,Consolas,\'Courier New\',monospace',
};

/** Same href as home/index.html, added as an enhancement only: clients that ignore it fall back to the tails. */
export const FONTS_HREF = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT,WONK@9..144,400..700,0..100,0..1&family=IBM+Plex+Mono:wght@400&family=Sora:wght@400;600&display=swap';

/** `--radius-sm` in css/styles.css. */
export const RADIUS = '3px';

export const SIZES = {
  cardWidth: 600,
  cardPadding: '32px 36px 24px',
  cardPaddingNarrow: '22px 20px 16px',
  narrowBreakpoint: 620,
  body: '16px',
  bodyLine: '1.6',
  small: '13px',
  smallLine: '1.65',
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
