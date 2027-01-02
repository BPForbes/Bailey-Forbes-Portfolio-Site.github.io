# tools/

Development helpers. The Cloudflare upload leaves them out (`.assetsignore`); GitHub
Pages publishes the whole repository, this folder included.

## icons.json

The subset of [Font Awesome Free](https://fontawesome.com) 6.7.2 that this site
uses, extracted from the `@fortawesome/fontawesome-free` package (a
devDependency) with `tools/extract-icons.mjs`.

Icons are inlined as `<svg class="icon">` at each use site rather than loaded
from a CDN. The whole library is roughly 1.4 MB of webfonts plus its stylesheet;
the icons actually used are a few KB of path data, they inherit
`currentColor`, and they need no third-party request at runtime (DESIGN.md R29).

Icon shapes are CC BY 4.0. Attribution is in the site README.

To add an icon: add its name to `extract-icons.mjs`, run
`node tools/extract-icons.mjs`, then paste the markup from `icons.json`.

## contrast.py

Every role-token pair that carries text, a control boundary or a focus ring,
in all four renderings (light / dark × standard / high contrast), against its
WCAG 2.2 AA floor. It reads the values from `css/styles.css`, so a changed token
needs no second edit. It also checks code colours, and the newsletter's email palette in its light
and dark themes (`newsletter-worker/email/tokens.mjs`). `python3 tools/contrast.py`
exits non-zero on a failure.

## audit-a11y.mjs

The rendered-page audit DESIGN.md B5 describes: text contrast against the
real painted background, standalone target sizes, horizontal overflow, focus
rings, console errors and the Display control's keyboard behaviour, on every
page, in every rendering, at 320 / 768 / 1280 px. (The focus rings and the Display
control are checked once a page, in the dark theme at 1280 px.) At 1280 px it also
opens every fold-out and presses every radio button, and audits what they were hiding.

Then it uses the pages, at 320, 390 and 1280 px. Every radio button and timeline row it
presses must stay under the finger, with the rocket level with it. An address must
open on the part it names, Back must find what was open, and the rocket must
arrive. With the browser's own text at 200%, no page may run off the side of a phone.

It takes about two minutes and ends with `AUDIT CLEAN`, or lists what it found.
Needs a server on port 4173 (`python3 -m http.server 4173`) and Playwright's
Chromium:

```bash
node tools/audit-a11y.mjs                               # http://localhost:4173
node tools/audit-a11y.mjs http://localhost:8080         # another address
CHROMIUM=/path/to/chromium node tools/audit-a11y.mjs    # another browser
```

## page-shell.mjs

The `<head>`, header and footer that every page shares, written into the pages'
HTML so they are there at first paint and with scripting off. `npm run pages`
rewrites the pages in place; `node tools/page-shell.mjs --check` lists the ones
that differ. The release articles use the same functions.

It also writes what a shared link shows: each page's one address, its title and
description, and `images/share.jpg`.

## share-picture.mjs

Takes `images/share.jpg` from the opening of the home page. Run it again when the
name, the line under it or the photograph changes. It needs a server, like the audit:

```bash
node tools/share-picture.mjs                            # http://localhost:4173
```
