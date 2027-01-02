# AGENTS.md — Newsletter API

A separate Cloudflare Worker, `portfolio-newsletter`. It takes sign-ups from the site
(Turnstile, rate limit, confirmed opt-in), adds confirmed addresses to a Resend segment,
and sends one Resend broadcast per changed newsletter file that the metadata sync reports. It has
no database. It is not part of the static site and has
no route on the domain.

## Rules for this folder

- Tests live in `newsletter-worker/tests/`. Run
  `node --test "newsletter-worker/tests/*.test.mjs"` after any change. They are outside
  `npm test`'s glob.
- Validate the Wrangler config with a dry run before a deploy:
  `node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config newsletter-worker/wrangler.jsonc`.
- Secrets (`TURNSTILE_SECRET`, `RESEND_API_KEY`, `NEWSLETTER_CONFIRM_KEY`,
  `NEWSLETTER_SEND_TOKEN`, `RESEND_WEBHOOK_SECRET`) are set with `wrangler secret put`. Never write one into
  `wrangler.jsonc`, a `.dev.vars` file, a test, a workflow or a log line.
- Subscriber addresses live only at Resend, as contacts in the segment
  `NEWSLETTER_SEGMENT_ID`. Never copy them into the repository, a workflow log, an
  artifact, a broadcast name or a test fixture.
- Opt-in stays confirmed: an address becomes a contact only when its owner presses the
  button on the confirmation page. A plain GET never confirms, because mail scanners
  follow links. The welcome email after a confirmation is optional: its failure must
  never undo the subscription, and it keeps its idempotency key so a repeat press sends
  one.
- Every broadcast carries `{{{RESEND_UNSUBSCRIBE_URL}}}` in its text and HTML, so Resend
  gives each reader an unsubscribe link and keeps the state. Resend does not add the link
  on its own, so never drop the placeholder.
- An unsubscribed contact is deleted, not kept: `POST /api/newsletter/resend-events`
  takes Resend's `contact.updated` webhook, checks its Svix signature against
  `RESEND_WEBHOOK_SECRET` (with a five-minute window) before reading it, and deletes the
  contact only when it is unsubscribed and in `NEWSLETTER_SEGMENT_ID`. Never act on an
  unsigned delivery, and never delete a contact outside the segment.
- Each project that ships releases has a Resend topic, on by default, listed in
  `NEWSLETTER_TOPICS`. A contact is always given an explicit setting for every topic, so
  "every project" stays the default whatever a topic's own default is. A release goes out
  as one broadcast per project with that project's `topic_id`; an event whose project has
  no topic is skipped and reported, never sent to the whole segment.
- A project added after people have subscribed gets a topic created Opt-out (it cannot be
  changed later) and its id in `OFF_UNTIL_CHOSEN` in `index.mjs`, so nobody is added
  without choosing it and the preferences page reads an unset setting as off. `devops-team`
  is the first. Cloudflare builds this Worker from `main`, shortly after the site: until
  that build succeeds, a choice that names the new project is a 400.
- Experience updates are a second kind of choice. The Resend topic is listed as `experience`
  in `NEWSLETTER_TOPICS`, is not a project, and must be created with default subscription
  Opt-out (it cannot be changed later). Unset means off: read it only as `=== 'opt_in'`,
  and refuse a request for it, never drop it, while no topic is configured. The token's `k`
  is absent for projects only so older links still work. A projects-only sign-up for an
  existing contact writes an explicit experience opt-out, because a sign-up gives exactly
  the confirmed choice; the sign-up note says so before launch.
- Each experience role has its own Resend topic, created Opt-out, listed in
  `NEWSLETTER_TOPICS` under the role id (the home page's `article` id, the keys of
  `ROLE_LABELS` in `topics.mjs`). Like `experience`, a role topic reads as on only when it
  is explicitly `opt_in`. Roles follow experience: off with it, every role topic on when a
  request names no `roles`.
- A sign-up or save may carry `topics` (site topic ids) and `roles` (role ids) besides
  `kinds` and `projects`. Each list is checked against its allowlist in `topics.mjs`
  (`TOPIC_LABELS`, a copy of `src/topics.ts` kept equal by `tests/topics-parity.test.mjs`,
  and `ROLE_LABELS`); an unknown id is a 400, never dropped. `topics` change no Resend
  setting: the Worker only echoes them in emails and the manage link. The confirmation
  token signs the choice as `t` (projects), `r` (roles), `g` (topics) and `k` (kinds),
  each left out at its default (absent `r` is every role, absent `g` is no topic) so older
  links still mean what they meant; the manage token carries `g` only. A preferences
  save answers with a fresh manage token (`manage`) holding the saved topics, signed like
  the welcome email's; it is the only record of them.
- The "Your choice" block (`email/choice.mjs`, template variables `CHOICE_HTML` and
  `CHOICE_TEXT`) is built from allowlisted ids and the label maps only, never from request
  text. `CHOICE_HTML` is escaped here and passed unescaped, so the direct route refuses
  both keys from a caller. Empty Projects or Experience reads All when that kind is on and
  None when off; empty Topics reads None.
- `POST /api/newsletter/preferences` acts only on a signed token of purpose `m` (the
  welcome email's link to the site), never on an address in the request. A confirmation
  token (`c`) cannot manage.
- A broadcast is named `Project update` plus one short hash per event, and the send route
  reads existing broadcasts before creating one. Keep that check, or events are emailed
  twice.
- Email copy lives in `email/*.mjs` (one module per template, built from the shared
  `email/parts.mjs` and `email/tokens.mjs`) and is gathered by `templates.mjs`, the one
  public entry. Keep each template's `{{{NAME}}}`
  placeholders and its `variables` list in step (the tests check this).
- `POST /api/newsletter/email` is bearer-only, like `/send`, so the Worker is never an
  open relay. Its template list (`DIRECT_TEMPLATES`) never includes `confirm`.
- `POST /api/newsletter/experience` is bearer-only, like `/send`. It sends one broadcast
  per role, named `Experience update` plus a short hash per event, to that role's topic,
  and one for figures (and any event without a role) to the `experience` topic in
  `NEWSLETTER_TOPICS`. A role without a topic is skipped and reported. With neither kind
  of topic, or figures without the `experience` topic, it answers 503 and sends nothing;
  never send a broadcast without `topic_id`. Every one of these topics must be created
  Opt-out in Resend (the setting cannot be changed later). Every event link must start with
  `https://bailey-forbes.com/home/`, and more than 50 events is refused, not trimmed. Its
  email is `email/experience.mjs`, built from the shared parts; it keeps the unsubscribe
  placeholder in HTML and text.
- The sign-up answer is the same whether or not the address is already subscribed.
- The API enforces exact hostnames and the action `contact` itself: the page renders one
  Turnstile widget for both email forms (`src/turnstile.ts`), and each sign-up spends its
  own single-use token. Do not relax either check.
- An event link must start with `https://github.com/BPForbes/` or
  `https://bailey-forbes.com/`. `scripts/lib/newsletter.mjs` enforces the same list.
- `NEWSLETTER_FROM` must match the verified Resend domain.
- `PROJECTS` in `email/update.mjs` (re-exported by `templates.mjs`) names each project in update emails (name, site page). Keep repositories out of it: `scripts/project-sources.mjs` is the one map from
  projects to repositories, and the sync sends the repository as each event's `source`.
  What changed also comes from the event. A new project without an entry still gets a
  section, with its id as the name.
- A project's email is its newsletter file (`newsletter.html`, `.md` or `.txt`, one per
  repository, README "The newsletter file"). Nothing in a pull request sends one. The event
  carries it as `file`, and each file is a broadcast of its own. How one is written is
  `docs/agents/newsletter-design.md`; the sync turns it into HTML in the standard's styles and
  `fileBody()` puts that in the shared frame. Never send a file outside the frame.
  `email/file.mjs` holds the last checks once, for the sync and for this Worker: HTML and CSS
  only, https links and pictures, no placeholder. Never send a file without them, and
  never strip what they refuse: the author gets the reason instead. Event kinds and
  `version` are validated again here too; keep both lists in step.
- The `Newsletter: skip` commit line and the `no-newsletter` label apply to Experience
  changes only.
- An event's `article` and `image` come from `scripts/release-pages.mjs`. The Worker takes
  them only under `https://bailey-forbes.com/projects/<id>/releases/<slug>/` (a picture
  must be that folder's `after.png` or `after.gif`, and a `still` must be a PNG) and
  refuses the whole send otherwise. Keep that check and `scripts/lib/release-articles.mjs`
  in step.
- Deploying this Worker, setting its secrets, creating the Resend segment and topics
  (the four role topics included) and publishing templates are human steps (README,
  "Role topics and the choice block"). Do not run `wrangler deploy` or `wrangler secret`, or call Resend with a real key,
  without a request to do it. Do not send a test email or broadcast to a real address.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](../AGENTS.md): the newsletter API
- [`newsletter-worker/CLAUDE.md`](CLAUDE.md): Claude Code imports this file
- [`DESIGN.md`](../DESIGN.md): the email design notes in Part B
- [`docs/agents/newsletter-design.md`](../docs/agents/newsletter-design.md): how a newsletter file is written and looks
- [`docs/agents/deployment.md`](../docs/agents/deployment.md): the newsletter runbook and deploy rules
