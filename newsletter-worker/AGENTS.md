# AGENTS.md — Newsletter API

A separate Cloudflare Worker, `portfolio-newsletter`. It takes sign-ups from the site
(Turnstile, rate limit, confirmed opt-in), stores addresses in D1, and sends one email per
migration batch that the metadata sync reports. It is not part of the static site and has
no route on the domain.

## Rules for this folder

- Run `node --test newsletter-worker/index.test.mjs` after any change. The file is outside
  `npm test`'s glob.
- Validate the Wrangler config with a dry run before a deploy:
  `node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config newsletter-worker/wrangler.jsonc`.
- Secrets (`TURNSTILE_SECRET`, `RESEND_API_KEY`, `NEWSLETTER_SIGNING_KEY`,
  `NEWSLETTER_SEND_TOKEN`) are set with `wrangler secret put`. Never write one into
  `wrangler.jsonc`, a `.dev.vars` file, a test, a workflow or a log line.
- Subscriber addresses live only in D1. Never copy them into the repository, a workflow
  log, an artifact or a test fixture.
- Opt-in stays confirmed: no address gets an update until its owner presses the button on
  the confirmation page. A plain GET never confirms or unsubscribes, because mail
  scanners follow links.
- Every update email carries an unsubscribe link and the RFC 8058 `List-Unsubscribe`
  headers. Unsubscribing deletes the row.
- The sign-up answer is the same whether or not the address is already subscribed.
- The API enforces exact hostnames and the action `newsletter` itself. Do not relax
  either.
- An event link must start with `https://github.com/BPForbes/` or
  `https://bailey-forbes.com/`. `scripts/lib/newsletter.mjs` enforces the same list.
- `NEWSLETTER_FROM` must match the verified Resend domain.
- Deploying this Worker, creating its D1 database and setting its secrets are human
  steps. Do not run `wrangler deploy`, `wrangler d1` or `wrangler secret` without a
  request to do it. Do not send a test email to a real address.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](../AGENTS.md): the newsletter API
- [`newsletter-worker/CLAUDE.md`](CLAUDE.md): Claude Code imports this file
- [`docs/agents/deployment.md`](../docs/agents/deployment.md): the newsletter runbook and deploy rules
