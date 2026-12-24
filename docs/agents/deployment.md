# Deployment

Read this before changing workflows, Wrangler configuration, DNS-facing files, or
anything that decides what is published. Root instructions: [`AGENTS.md`](../../AGENTS.md).

## What is deployed, and where

| Thing | Config in this repo | Published to | Trigger |
|---|---|---|---|
| The static site (this repo) | `.github/workflows/static.yml` | GitHub Pages, the current origin for `bailey-forbes.com` (`CNAME`) | Push to `main` |
| The same tree as Workers static assets | `wrangler.jsonc` (root), `.assetsignore` | Cloudflare Workers, not yet the live domain | Cloudflare Workers Builds, connected to this repository |
| Contact API | `contact-worker/wrangler.jsonc`, `contact-worker/index.mjs` | `portfolio-contact.<account>.workers.dev` only | Manual `wrangler deploy`, after secrets and sender are ready |
| Newsletter API | `newsletter-worker/wrangler.jsonc`, `newsletter-worker/index.mjs`, a Resend segment | `portfolio-newsletter.<account>.workers.dev` only | Manual `wrangler deploy`, after the segment, secrets and sender are ready |
| Demo API | `demo-worker/wrangler.jsonc`, `demo-worker/index.mjs` | `portfolio-demo.<account>.workers.dev` only; not deployed as of 24 Dec 2026 | Manual `wrangler deploy`, by the owner |
| Typecheck | `.github/workflows/typecheck.yml` | Nothing; it gates pull requests and pushes | Pull request and push to `main` |
| Metadata refresh | `.github/workflows/sync-project-metadata.yml` | Commits generated data and release articles, which then deploy; then posts migrations to the newsletter API when configured | Daily, manual, or `portfolio-project-updated` |

## GitHub Pages (the live site today)

`static.yml` runs on every push to `main`:

1. `npm ci`
2. `npm run build`: `tsc --noEmit`, then `tools/build.mjs`, which bundles `js/`,
   vendors KaTeX into `css/vendor/`, and emits `modules/` for the tests
3. `actions/upload-pages-artifact` with `path: '.'`, so the whole repository root is
   published, not just a build folder
4. `actions/deploy-pages`

Consequence: anything committed to the repository root is public at its path. That
includes `AGENTS.md`, `CLAUDE.md`, and everything under `docs/`. Do not put secrets,
tokens, account credentials, or private notes anywhere in the tree. The Cloudflare
account identifier in `contact-worker/wrangler.jsonc` is already public.

`npm run build` must pass before publishing. A failed build leaves the previous
Pages tree in place.

## Cloudflare Workers (the static assets Worker)

Root `wrangler.jsonc`:

- Name `bailey-forbes-portfolio-site-github-io`, assets directory `.`,
  `html_handling: auto-trailing-slash`, `not_found_handling: 404-page`.
- `preview_urls: true`, so branch previews get their own URL.
- `.assetsignore` keeps out of the Worker's assets: `.git`, `.github`, `.claude`,
  `node_modules`, `modules`, `src`, `tests`, `tools`, `scripts`, `contact-worker`, `newsletter-worker`,
  `demo-worker`,
  the package files, and the `.env` and `.dev.vars` family. Add a path there when a
  new folder should never be served. Note that `.assetsignore` only affects this
  Worker; it does not change what GitHub Pages publishes.

Workers Builds runs `npm run build` and then publishes. For a branch, the README's
preview command is `npx wrangler versions upload`. Do not run `wrangler deploy` for
the static site by hand.

The live domain is still GitHub Pages. Moving `bailey-forbes.com` to the Worker is a
DNS and custom-domain change made in the Cloudflare dashboard, which is not in this
repository. Do not change `CNAME` on your own.

## The contact API

`contact-worker/README.md` is the runbook. In short:

- The API is separate from the site and from every project. It answers only at the
  `portfolio-contact` workers.dev address. It has no routes and no custom domain.
- Secrets `TURNSTILE_SECRET` and `RESEND_API_KEY` are encrypted Worker secrets, set
  with `wrangler secret put`. Never in a file, a log, or the frontend. The Resend key
  is sending-only and scoped to the verified domain.
- `CONTACT_FROM` must match the verified Resend domain before a deploy. The sender
  verification is an owner step at Namecheap and Resend.
- Validate before deploy: `node --test contact-worker/index.test.mjs`, then
  `node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config contact-worker/wrangler.jsonc`.
- Turnstile is configured for `bailey-forbes.com` and `www.bailey-forbes.com` in managed
  mode, with pre-clearance off. The API enforces exact hostnames and the action `contact`
  on its own, because a Turnstile hostname entry also admits subdomains.
- The contact form is not published until the sender is verified and the key is set.
  See the "Contact form addition" note in `DESIGN.md`.

## The newsletter API

`newsletter-worker/README.md` is the runbook. In short:

- A second Worker, `portfolio-newsletter`, on its workers.dev address only. Subscribers
  are Resend contacts in one segment (`NEWSLETTER_SEGMENT_ID`), never in this repository.
- Confirmed opt-in: the email link opens a page, and only its button adds the contact.
  Updates are Resend broadcasts to the segment, one per project and scoped to that
  project's Resend topic (`NEWSLETTER_TOPICS`, on by default), with Resend's per-reader
  unsubscribe link. Visitors narrow what they get with the form's "Newsletter topics"
  boxes (which start from the site's topic filter); the confirm and welcome emails show
  the choice (`CHOICE_HTML`, `CHOICE_TEXT`).
  Resend's signed `contact.updated` webhook tells the Worker about an unsubscribe, and the
  Worker deletes that contact.
- `sync-project-metadata.yml` keeps the pre-sync snapshot and, when it commits new facts,
  runs `scripts/newsletter-notify.mjs`. That script posts release events (promotion pull
  requests, new `A.0.0` versions, and pull requests marked with the `newsletter` label or
  a `Newsletter:` line, see `newsletter-worker/README.md`) to the Worker with the `NEWSLETTER_SEND_TOKEN`
  secret, passed through `env:` only. With `NEWSLETTER_SEND_URL` or the secret unset it
  lists the events and sends nothing.
- Before the commit, the same job plans those events (`--plan`) and, when there are any,
  installs Playwright's Chromium and runs `scripts/release-pages.mjs`: one release article
  per project under `projects/<id>/releases/`, with pictures of the project's public build,
  committed with the metadata. The notify step (`--events`) then waits up to 15 minutes
  (`NEWSLETTER_LIVE_TIMEOUT_SECONDS`) for the articles to be live before it sends. The
  pictures are files in this repository, so there is no image storage to set up.
- The plan is also kept in `data/newsletter-pending.json`, committed with the metadata.
  When the send fails, the file stays and the next sync plans those events again (for up
  to 30 days), even if no repository fact moved; once a send succeeds the job removes the
  file in a second commit. The Worker takes 20 events a request, so the notify step sends
  a larger plan in several requests. The Worker skips anything already announced, so a
  retry never emails twice.
- Secrets `TURNSTILE_SECRET`, `RESEND_API_KEY` (full access, because a sending-only key
  cannot manage contacts or broadcasts), `NEWSLETTER_CONFIRM_KEY`, `NEWSLETTER_SEND_TOKEN` and `RESEND_WEBHOOK_SECRET` (the Resend webhook's signing secret) are Worker secrets set with `wrangler secret put`. The send
  token is also a GitHub Actions secret; the URL is a repository variable.
- Validate before deploy: `node --test "newsletter-worker/tests/*.test.mjs"`, then
  `node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config newsletter-worker/wrangler.jsonc`.
- Email copy is in `newsletter-worker/email/` (gathered by `newsletter-worker/templates.mjs`). `scripts/newsletter-templates.mjs --apply`
  (owner, with a full-access key in the environment) publishes it to Resend, and
  `NEWSLETTER_RESEND_TEMPLATES = "on"` makes the Worker send by template alias.
- `POST /api/newsletter/email` sends one templated email to one address and needs the
  send token, so it is not a public route.
- Experience updates: `notify-experience.yml` runs `scripts/experience-notify.mjs` when
  `home/index.html` or the résumé changes on `main`. It posts the changed roles and figures
  to `POST /api/newsletter/experience` (the send URL with `/send` replaced by `/experience`,
  the same token) and sends only when the repository variable `NEWSLETTER_EXPERIENCE` is
  exactly `on`. The Worker sends one broadcast per role to that role's topic and one for
  figures to the `experience` topic, all keys of `NEWSLETTER_TOPICS` and all created with
  default subscription Opt-out, and answers 503 while the topics it needs are unset. A manual run takes `before` and `after` commits and defaults
  to a dry run.
- Creating the Resend segment and topics (the four role topics included), setting
  secrets, publishing templates and deploying are owner steps.

## The demo API

`demo-worker/README.md` is the runbook. In short:

- A third Worker, `portfolio-demo`, asks a Workers AI model to plan the "What if" sprint on
  the DevOps team page. Until it is deployed and named in `WHATIF_API`
  (`src/whatif-api.ts`), the page plays a scripted sprint and sends nothing.
- It stays inside Cloudflare's free 10,000 Neurons a day: a Durable Object reserves each
  run before the model is asked and stops at `DAILY_NEURONS` (5,000). It stores a date and
  two numbers, and nothing from a visitor.
- The only secret is `TURNSTILE_SECRET`, the same widget as the email forms, with its own
  action, `what-if`.
- Validate before deploy: `node --test "demo-worker/tests/*.test.mjs"`, then
  `node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config demo-worker/wrangler.jsonc`.
- Deploying, the secret, and a trial against the real model (`demo-worker/trial.mjs`) are
  owner steps.

## Flinstone's Cloudflare pieces (other repository, listed for linking)

- A Worker `flintstone-lab` in `BPForbes/Bailey-Forbes-Flinstone/infra/cloudflare`,
  routed to `flintstone.bailey-forbes.com`. It proxies the lab and holds a Durable Object
  per chat room.
- The portfolio's parent page needs cross-origin isolation headers (COOP, COEP
  `credentialless`, Permissions-Policy) so the lab's iframe can boot. Those are Transform
  Rules set in the Cloudflare dashboard. They are not in this repository, so an agent
  cannot see or verify them here. If the lab stops attaching, check that dashboard setting
  before changing any file in this repository.

## KeyQuorum's Cloudflare pieces (other repository)

See [`keyquorum.md`](keyquorum.md). The relay and console are Workers in that repository,
deployed by its `workers.yml` under GitHub environments `cloudflare-staging` and
`cloudflare-production`. This repository never deploys them.

## Checks before any deploy-facing change

```bash
npm ci
npm run build                       # typecheck and bundle
npm test                            # node:test suite, runs the build first
node --test contact-worker/index.test.mjs
node --test "newsletter-worker/tests/*.test.mjs"
node --test "demo-worker/tests/*.test.mjs"
python3 -m http.server 4173         # then open http://localhost:4173/home/
```

Then run `tools/audit-a11y.mjs` and `tools/contrast.py` when the layout or tokens change
(see `tools/README.md`).

## Rules

- Work on a branch and open a pull request. `main` is protected by a ruleset. The
  metadata job is the only automation allowed past it, through its deploy key.
- Never edit generated files by hand. See the list in [`AGENTS.md`](../../AGENTS.md).
- Never publish a number the repository cannot trace. The footer dates and the
  "compiled on" line come from the build and the sync, and must stay that way.
- A workflow change touches a security boundary: the notify token, the deploy key, and
  the publish step. Keep `permissions` minimal, and never interpolate `${{ }}` values
  into a shell script that holds a token.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](../../AGENTS.md): what is deployed and where
- [`CLAUDE.md`](../../CLAUDE.md): the session hook and the skill install
- [`contact-worker/AGENTS.md`](../../contact-worker/AGENTS.md): the contact API runbook and deploy rules
- [`newsletter-worker/AGENTS.md`](../../newsletter-worker/AGENTS.md): the newsletter API runbook and deploy rules
- [`demo-worker/AGENTS.md`](../../demo-worker/AGENTS.md): the demo API runbook and deploy rules
- [`docs/agents/keyquorum.md`](keyquorum.md): KeyQuorum's Cloudflare pieces are deployed elsewhere
- [`docs/agents/multi-repo.md`](multi-repo.md): notify and sync feed the deploy
