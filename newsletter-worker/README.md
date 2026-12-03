# Portfolio newsletter API

Emails people who opted in when one of the portfolio's projects has a migration:

- a promotion pull request merged into a project's default branch (develop to main, or a
  pull request titled "Promote develop ..."), and
- a project's synced version moving to a new major `A.0.0` (Flinstone 5.2.2 to 6.0.0).

## How it fits together

1. A visitor enters an address in the "Project updates" form on the home page. The form
   is hidden until `NEWSLETTER_API` in `src/newsletter.ts` names this Worker.
2. The Worker checks Turnstile (action `newsletter`, exact hostnames) and a per-client
   rate limit, stores the address as `pending` in D1 and emails a confirmation link.
3. The link opens a page with a "Confirm subscription" button. Only the press confirms.
   Unconfirmed addresses are deleted after 7 days.
4. `.github/workflows/sync-project-metadata.yml` keeps the snapshot from before each sync.
   When the sync commits new facts, `scripts/newsletter-notify.mjs` compares the two and
   asks GitHub for promotion pull requests merged since the old snapshot, then posts the
   events to `/api/newsletter/send` with a bearer token.
5. The Worker sends one email per run to confirmed addresses (Resend batch, 100 per call,
   with an idempotency key) and records each event id in `sent_events`, so a repeated run
   sends nothing twice. If Resend refuses, nothing is recorded and the next sync retries.
6. Every email has an unsubscribe link and `List-Unsubscribe` / `List-Unsubscribe-Post`
   headers, so mail apps can unsubscribe in one click. Unsubscribing deletes the address.

## Setup (owner steps, in order)

1. Verify the sending domain in Resend if it is not already, and use a sending-only key.
   `NEWSLETTER_FROM` in `wrangler.jsonc` must be on that domain.
2. Done: the D1 database `portfolio-newsletter` exists and its id is in `wrangler.jsonc`.
   To recreate it, run `npx wrangler d1 create portfolio-newsletter` and replace the id.
3. Apply the schema:
   `npx wrangler d1 execute portfolio-newsletter --remote --file newsletter-worker/schema.sql --config newsletter-worker/wrangler.jsonc`.
4. In the Turnstile widget for bailey-forbes.com, nothing changes: the form uses the same
   site key as the contact form, with the action `newsletter`.
5. Set the secrets (each prompts for its value; never put one in a file):
   ```bash
   npx wrangler secret put TURNSTILE_SECRET --config newsletter-worker/wrangler.jsonc
   npx wrangler secret put RESEND_API_KEY --config newsletter-worker/wrangler.jsonc
   npx wrangler secret put NEWSLETTER_SIGNING_KEY --config newsletter-worker/wrangler.jsonc   # 32+ random bytes
   npx wrangler secret put NEWSLETTER_SEND_TOKEN --config newsletter-worker/wrangler.jsonc    # 32+ random bytes
   ```
6. Validate and deploy:
   ```bash
   node --test newsletter-worker/index.test.mjs
   node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config newsletter-worker/wrangler.jsonc
   node node_modules/wrangler/bin/wrangler.js deploy --config newsletter-worker/wrangler.jsonc
   ```
7. In this repository's GitHub settings, add the variable `NEWSLETTER_SEND_URL`
   (`https://portfolio-newsletter.<account>.workers.dev/api/newsletter/send`) and the
   secret `NEWSLETTER_SEND_TOKEN` (the same value as step 5).
8. Set `NEWSLETTER_API` in `src/newsletter.ts` to the Worker's origin to show the form.

Until steps 7 and 8 are done, the sync only lists what it would announce, and the form
stays hidden. Rotating `NEWSLETTER_SIGNING_KEY` invalidates every outstanding confirmation
and unsubscribe link, so do it only with a reason.

## What it stores

`subscribers`: address, `pending` or `confirmed`, and three timestamps. `sent_events`:
event id, time and recipient count. No names, IP addresses or tokens.
