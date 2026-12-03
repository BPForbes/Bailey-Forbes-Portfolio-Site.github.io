# Portfolio newsletter API

Emails people who opted in when one of the portfolio's projects has a migration:

- a promotion pull request merged into a project's default branch (develop to main, or a
  pull request titled "Promote develop ..."), and
- a project's synced version moving to a new major `A.0.0` (Flinstone 5.2.2 to 6.0.0).

Resend keeps the subscriber list (a segment of contacts) and the unsubscribe state. This
Worker has no database.

## How it fits together

1. A visitor enters an address in the "Project updates" form on the home page. The form
   is hidden until `NEWSLETTER_API` in `src/newsletter.ts` names this Worker.
2. The Worker checks Turnstile (action `newsletter`, exact hostnames) and a per-client
   rate limit, then emails a confirmation link. Nothing is stored yet, at Resend or here.
   Repeat sign-ups for one address within 10 minutes send one email (a Resend
   idempotency key).
3. The link opens a page with a "Confirm subscription" button. Only the press confirms:
   the Worker then adds the address as a subscribed contact in the segment
   `NEWSLETTER_SEGMENT_ID` (or resubscribes an existing contact and adds it). The link
   is signed with `NEWSLETTER_CONFIRM_KEY` and expires after 48 hours.
4. `.github/workflows/sync-project-metadata.yml` keeps the snapshot from before each sync.
   When the sync commits new facts, `scripts/newsletter-notify.mjs` compares the two and
   asks GitHub for promotion pull requests merged since the old snapshot, then posts the
   events to `/api/newsletter/send` with a bearer token.
5. The Worker reads the account's broadcasts, skips any event an earlier broadcast
   already announced (each broadcast is named "Project update" plus a short hash per
   event), then creates one broadcast to the segment and sends it. If a run stops between
   creating and sending, the next run sends that draft instead of a second copy. If
   Resend refuses, nothing is sent and the Worker answers with an error.
6. Every broadcast has Resend's per-reader unsubscribe link (`{{{RESEND_UNSUBSCRIBE_URL}}}`)
   in its text and HTML. Resend handles the unsubscribe page and stops later broadcasts
   to that contact.

## Setup (owner steps, in order)

1. In Resend, verify the sending domain if it is not already. `NEWSLETTER_FROM` in
   `wrangler.jsonc` must be on that domain. Create an API key for this Worker with full
   access: it reads and writes contacts and broadcasts, which a sending-only key cannot.
   The contact form's key can stay as it is.
2. In Resend, create a segment (for example "Project updates") and put its id in
   `NEWSLETTER_SEGMENT_ID` in `wrangler.jsonc`. The id is not a secret.
3. Optionally, set the unsubscribe page's title, colours and logo under Resend's
   unsubscribe page settings.
4. In the Turnstile widget for bailey-forbes.com, nothing changes: the form uses the same
   site key as the contact form, with the action `newsletter`.
5. Set the secrets (each prompts for its value; never put one in a file):
   ```bash
   npx wrangler secret put TURNSTILE_SECRET --config newsletter-worker/wrangler.jsonc
   npx wrangler secret put RESEND_API_KEY --config newsletter-worker/wrangler.jsonc          # the full-access key from step 1
   npx wrangler secret put NEWSLETTER_CONFIRM_KEY --config newsletter-worker/wrangler.jsonc  # 32+ random bytes
   npx wrangler secret put NEWSLETTER_SEND_TOKEN --config newsletter-worker/wrangler.jsonc   # 32+ random bytes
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
stays hidden. Rotating `NEWSLETTER_CONFIRM_KEY` invalidates outstanding confirmation
links only; existing subscribers are not affected.

## What it stores

Nothing in Cloudflare. At Resend: a contact (the address and its subscription state) in
one segment, created only after the confirmation press, and the broadcasts sent. Broadcast
names carry short hashes of event ids, never addresses. Deleting the segment or a contact
in Resend removes it.
