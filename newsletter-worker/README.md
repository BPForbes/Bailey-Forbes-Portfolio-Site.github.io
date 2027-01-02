# Portfolio newsletter API

Emails people who opted in when one of the portfolio's projects changes its newsletter
file.

## The newsletter file

Each project's own repository holds **one** file at its root. The file is the email:

| File | Subject | How it is sent |
|---|---|---|
| `newsletter.html` | its `<title>` | in the shared frame and styles |
| `newsletter.md` | its first `# heading` | the same |
| `newsletter.txt` | its first line | the same |

How to write one is the
[newsletter design standard](../docs/agents/newsletter-design.md): the blocks, and how to show
code, changes, formulas, diagrams and definitions. Two starter files are beside it.

To send an email, change the file and merge it into the project's default branch. The next
sync sees the new contents and sends them once; it does not matter which pull request
brought the change. A merge that leaves the file alone emails nobody, and contents sent
before are not sent again. Pull request titles, descriptions, labels, promotions and new
versions send nothing.

Check a file before merging it. This sends nothing:

```bash
node scripts/newsletter-preview.mjs path/to/project/newsletter.html --out .preview
```

A file that breaks the standard, or a second newsletter file, is not sent; the sync run
shows a warning with the line and the reason, and goes on. Fix the file and the next sync
sends it. The frame adds the unsubscribe link and the postal address. Everything in the file
is public, as the repository is.

`data/newsletter-files.json` records the version of each file last planned. The files
in `scripts/lib/` do the work: `newsletter-doc.mjs` reads and checks a file,
`newsletter-code.mjs` reads the code it names, `newsletter-pictures.mjs` draws its formulas
and diagrams, and `newsletter-render.mjs` writes the email and the page. The Worker checks
the finished email again (`email/file.mjs`).

A subscription covers every project. A visitor can narrow it with the form's own
"Newsletter topics" boxes, which copy the home page's "Filter by topic" until the visitor
changes one and never change the filter: the projects and experience roles tagged with
any chosen topic are the ones emailed. Its "Projects" group adds single projects by name to
those the topics match, and does not narrow experience updates. Each project that ships releases is a Resend
topic, on by default (`NEWSLETTER_TOPICS`), and each release is one email sent only to its
project's topic. The DevOps Multi-Agent Team topic is the exception: it was added after
people had subscribed, so it was created **Opt-out** and nobody already on the list gets it
until they save a choice that includes it. A new sign-up for every project does include it. Each experience role is a topic too (see "Role topics and the choice
block").

Resend keeps the subscriber list (a segment of contacts). When someone unsubscribes, Resend
tells this Worker and the Worker deletes that contact, so the address is not kept. This
Worker has no database.

## How it fits together

1. A visitor enters an address in the "Project updates" form on the home page and ticks
   its consent box, or ticks "Also email me project updates" on the contact form, which
   reuses the address typed there and always covers every project. A line above the
   form's address says which projects and roles the chosen newsletter topics would email;
   with no topic chosen, that is every one. The form sends `{ kinds, topics, projects,
   roles }`. Both are hidden until `NEWSLETTER_API` in
   `src/newsletter-api.ts` names this Worker. No Cloudflare feature tells a site a
   visitor's email address, so a true one-click opt-in is not possible; the box is the
   shortest honest path.
2. The Worker checks Turnstile (action `contact`, exact hostnames) and a per-client
   rate limit, then emails a confirmation link. The link carries the choice, signed
   (claims `t`, `r`, `g`, `k`, below), and the email shows it as "Your choice". Nothing is stored yet, at Resend or here.
   Repeat sign-ups for one address within 10 minutes send one email (a Resend
   idempotency key).
3. The link opens a page with a "Confirm subscription" button. Only the press confirms:
   the Worker then adds the address as a subscribed contact in the segment
   `NEWSLETTER_SEGMENT_ID` (or resubscribes an existing contact and adds it), sets every
   project topic to exactly the confirmed choice, and sends one short welcome email. The
   welcome email links to the site's form in preferences mode
   (`/home/#newsletter-manage=<token>`, purpose `m`, 30 days), where the newsletter
   topic boxes change the choice through `POST /api/newsletter/preferences` and a button removes the
   address. Signing up again with another selection also replaces the choice, after its
   own confirmation. Every update's footer links to the sign-up form (`#newsletter-form`),
   not to a signed preferences link, so a reader changes their choice from an update by
   signing up again and confirming. The link is signed with `NEWSLETTER_CONFIRM_KEY` and expires
   after 48 hours. A welcome email that fails does not undo the subscription.
4. When `.github/workflows/sync-project-metadata.yml` finds new facts,
   `scripts/newsletter-notify.mjs` reads each project's newsletter file and compares it with
   the version in `data/newsletter-files.json`, then posts the changed ones to `/api/newsletter/send`
   with a bearer token. In the workflow this happens in two steps: before the commit,
   `--plan` writes the events to a file and `scripts/release-pages.mjs` writes a release
   article for each project in it (below); after the push, `--events` sends that file,
   at most 20 events a request (the Worker's limit). The plan is also committed as
   `data/newsletter-pending.json`; if the send fails, the next sync plans those events
   again (for up to 30 days), and the file is removed once a send succeeds.
5. The Worker reads the account's broadcasts, skips any event an earlier broadcast
   already announced (each broadcast is named "Project update" plus a short hash per
   event), then creates one broadcast per project, scoped to that project's topic
   (`topic_id`), and sends it. An event for a project without a topic is skipped and
   listed in the answer. If a run stops between
   creating and sending, the next run sends that draft instead of a second copy. If
   Resend refuses, that project and the ones after it are not sent, and the Worker
   answers with an error that lists what already went out.
6. The Worker writes Resend's per-reader unsubscribe placeholder
   (`{{{RESEND_UNSUBSCRIBE_URL}}}`) into every broadcast's text and HTML; Resend does not
   add one on its own. Resend fills in each reader's link, handles the unsubscribe page
   and stops later broadcasts to that contact.
7. Resend then sends a signed `contact.updated` webhook to
   `/api/newsletter/resend-events`. The Worker checks the signature (`RESEND_WEBHOOK_SECRET`),
   and if the contact is in the segment and now unsubscribed, deletes the contact. A
   failed delete answers 502 so Resend retries. Someone who signs up again later goes
   through the confirmation email like any new address.

### Choosing what to receive

A sign-up or a preferences save may carry `kinds`, a non-empty list of `"projects"` and
`"experience"` without repeats. Absent on a sign-up means projects only, so the contact
form and cached pages keep working; absent on a save leaves the experience setting as it
is. An empty or unknown list is a 400 ("Choose at least one kind of update."). Asking for
`experience` while `NEWSLETTER_TOPICS` has no `experience` key is a 503 ("Experience
updates are not available yet."), never a silent drop.

The confirmation token carries `k` (`p`, `e` or `pe`), left out for projects only, so
links signed before this change still confirm as projects only; an unknown `k` is an
invalid link. Experience only sets every project topic to opt out and the experience topic
to opt in. Once the experience topic is configured, every contact gets an explicit
experience setting, and a reader's experience choice is read as on only when it is
explicitly opt in: unset is off.

Create the experience topic in Resend with default subscription **Opt-out**. The default
cannot be changed later, and an Opt-in topic would subscribe every existing contact.

A request may also carry `topics` (site topic ids, the reader's newsletter topics) and
`roles` (experience role ids, the home page's `article` ids). Each is checked against an
allowlist in `topics.mjs` (`TOPIC_LABELS`, `ROLE_LABELS`); an unknown id is a 400. The
Worker has no build step, so `TOPIC_LABELS` is a copy of `src/topics.ts`;
`tests/topics-parity.test.mjs` fails when the two differ, so change both together. Absent
`roles` means every role; roles only matter while experience is on. `topics` set nothing
at Resend: the Worker echoes them in the "Your choice" block and the manage link. The
confirmation token signs the choice as `t` (projects), `r` (roles), `g` (topics) and `k`
(kinds), each left out at its default; the manage token carries `g`. Topics are kept
nowhere else, so a preferences save answers with a fresh manage token (`manage`) carrying
the saved topics; the page uses it for the rest of the visit and offers it as a link to
bookmark. A link in an older email still opens the topics it was signed with.

### Role topics and the choice block

Each experience role has its own Resend topic, listed in `NEWSLETTER_TOPICS` under the
role id (`role-homework-central-migration`, `role-baker-hill-intern`,
`role-emr-client-project`, `role-iu-homework-central-tutor`). A choice with experience on
opts in to the `experience` topic and to the chosen role topics (every role when `roles`
is absent); with experience off, all of them are opted out. Like `experience`, a role
topic reads as on only when it is explicitly `opt_in`. `/experience` sends a role's
changes to that role's topic and figures to `experience`.

Owner steps (agents do not do these):

1. In Resend, create the four role topics with default subscription **Opt-out** (it
   cannot be changed later; Opt-in would subscribe every existing contact) and add each
   id to `NEWSLETTER_TOPICS` under its role id, then redeploy. A role without a topic is
   skipped by `/experience` and reported.
2. If `NEWSLETTER_RESEND_TEMPLATES` is on, publish the confirm and welcome templates again
   (`scripts/newsletter-templates.mjs --apply`, or edit them by hand) so they carry
   `CHOICE_HTML` and `CHOICE_TEXT`. Until then they send without the block.
3. Test once with a throwaway address: sign up with a few topics and one role, check the
   "Your choice" block in the confirm and welcome emails and the Resend contact's topics,
   then unsubscribe and check the contact is deleted.

## Email templates

`templates.mjs` gathers every email, each written once in `email/` (one module per template), as styled HTML plus plain text, with Resend's
variable syntax (`{{{NAME}}}`):

| Name | Alias in Resend | Variables | Used for |
|---|---|---|---|
| `confirm` | `newsletter-confirm` | `CONFIRM_URL`; optional `PROJECTS`, `UPDATES`, `CHOICE_HTML`, `CHOICE_TEXT` | the confirmation link |
| `welcome` | `newsletter-welcome` | `PREFERENCES_URL`; optional `PROJECTS`, `UPDATES`, `CHOICE_HTML`, `CHOICE_TEXT` | after a confirmation |
| `message` | `newsletter-message` | `MESSAGE`, `HEADING` (optional) | a plain message to one address |
| `update` | not published | `SUBJECT`, `ITEMS_HTML`, `ITEMS_TEXT`; optional `PREHEADER`, `ISSUE_DATE`, `WORD_COUNT`, `NOTE_HTML`, `INDEX_HTML`, `ADDRESS_HTML`, `ADDRESS_TEXT` | project-update broadcasts |

`CHOICE_HTML` and `CHOICE_TEXT` are the "Your choice" block (`email/choice.mjs`): three
rows, Topics (the topic labels, or None), Experience (the role names, All, or None when
experience is off) and Projects (the project names, All, or None when projects are off).
The Worker builds them from allowlisted ids and the label maps only; `CHOICE_HTML` is
markup it has escaped, so it is passed unescaped, and the direct route refuses both keys
from a caller. Both fall back to empty, so templates published before them still read the
same; publish the new copies to show the block when sending by alias. The preferences
route's `read` and `save` answers carry the same choice as data, `choice: { topics,
experience, projects, rows }` (`experience` is left out of a save that did not change it).

An update has one story per project, built by `updateVariables` in `email/update.mjs`
(`projectSection` and `PROJECTS` are in the same file). The first project is the lead
story: the project's tag and version, a title (the change's own title when the project has
one change, otherwise the project's name linked to its page), the release picture and a
"Read what changed" button when there is an article, and links to the project page and
its source repository. Every other project is a compact story: tag, title, a sentence or
two, and a "Read what changed" link, with no picture or button. With two or more projects
a "This issue" index sits above the stories. The repository comes with the event
(`source`, from `scripts/project-sources.mjs`), so the Worker keeps no copy of that
mapping. Colours come from the site's tokens (`email/tokens.mjs`), not from the project.
The subject names the project and change when there is one project, and the projects
when there are several. A project the map does not know gets its id as the name and the
home page as its link; add a name and page to `PROJECTS` when you add a project.

The optional variables are built in JavaScript and left out when empty:
`PREHEADER` (the hidden line some inboxes show beside the subject), `ISSUE_DATE` (such as
`7 DEC 2026`), `WORD_COUNT` (`~N WORDS`, the email's approximate length rounded to the nearest 10), `NOTE_HTML` (a short "From Bailey" note), `INDEX_HTML` and
`ADDRESS_HTML`/`ADDRESS_TEXT`. `updateBody(events, { note, address })` takes the note and
the address as plain text and escapes them; nothing calls it with a note yet.

### Postal address

The three Resend templates already published from the dashboard (confirm, welcome, message) must be deleted and re-created with `scripts/newsletter-templates.mjs --apply`, or edited by hand, before the template switch is on; the old ones lack `UPDATES`.

Set `NEWSLETTER_POSTAL_ADDRESS` in `wrangler.jsonc` (a plain, non-secret variable) to
the sender's postal address, up to 300 characters, with a line break between lines. The
update email prints it as the last footer line; with the variable empty it prints
nothing. Transactional emails (confirmation, welcome, message) never carry it. Bailey must set it before
production sends: bulk promotional email generally has to carry a sender's mailing
address, which is a legal matter for him, and a P.O. box is the usual way to avoid
publishing a home address. The repository does not hold an address.

### Release articles and pictures

Each project in an update gets a page on the site, `projects/<id>/releases/<version>/`
(or the date when there is no version), written by `scripts/release-pages.mjs` and
committed with the metadata. The page shows the newsletter itself, with code
previews and definitions that open (`src/newsletter-peek.ts`), formulas and diagrams. For Flinstone, KeyQuorum and QPU the job
opens the project's public build in a headless browser (the scenes are in
`scripts/release-scenes.mjs`), saves `after.png` and, when the scene takes frames,
`after.gif` (ffmpeg, 600 px wide, kept only under 1 MB). The previous release's
`after.png` is the "before", and the page ends with the live lab. Homework Central has
no public build, so its articles have no pictures. A scene that fails leaves the article
without pictures and says why in the run; it never stops the sync.

The events then carry `article` and `image`. The Worker accepts only addresses under
`https://bailey-forbes.com/projects/<id>/releases/`. A newsletter's
email starts with "Read on the web", which links to the page; a picture of the live project
is on the page only. Give the version its git tag before the sync runs, or the page is filed
under the version before it. A second newsletter for the same version replaces the first one's page. An event without a file (one left unsent from before files) keeps the
older design, with the picture and a "Read what changed" button. Before sending, the notify step waits up to
`NEWSLETTER_LIVE_TIMEOUT_SECONDS` (900 by default) for each article and picture to be
live; an article still missing then is linked without its picture, and a newsletter
file whose page, formulas or diagrams are missing waits for the next sync. The pictures are
files in the site's repository, so there is nothing to set up for image storage.

By default the Worker fills these copies itself. To edit them without a code change,
publish them to Resend once (`node scripts/newsletter-templates.mjs` lists them;
`RESEND_API_KEY=... node scripts/newsletter-templates.mjs --apply` creates and publishes
them), then set `NEWSLETTER_RESEND_TEMPLATES` to `"on"` in `wrangler.jsonc` and deploy.
From then on the Worker sends by alias, so an edit published in Resend's dashboard takes
effect on the next email. If Resend cannot use a template, the Worker sends its own copy
instead. Broadcasts cannot use Resend templates, so `update` is always filled here.

## Experience updates

`POST /api/newsletter/experience` announces changes to the Experience section of
`home/index.html` (a role added, a role updated, the figures). It takes the same bearer
token as `/send` and is called by the notify-experience workflow, once for each change to
the page on `main`:

```json
{ "events": [ { "id": "experience:<sha12>:<roleId|figures>:<kind>", "kind": "role-added",
    "roleId": "role-baker-hill-intern", "title": "...", "org": "...", "when": "...",
    "bullets": ["..."], "href": "https://bailey-forbes.com/home/#role-baker-hill-intern" } ],
  "note": "A sentence from Bailey.", "resume": true }
```

- `kind` is `role-added`, `role-updated` or `figures`. A `role-updated` event may carry
  `changes` (`{ "title": true, "org": true, "when": true }`: which of those fields
  changed, shown as they read now) and `bullets` (the added or changed ones). A `figures`
  event carries `figures`: `[{ "label", "from"?, "to" }]` and at least one.
- One to 50 events; more is refused with 400, never trimmed. Limits are plain text:
  title 200, org 200, when 200, a bullet 500 (12 bullets), a figure label 200 and value
  100 (30 figures), the note 300. Control characters are dropped, and `{` and `}` are
  removed from event text so none can read as a Resend placeholder.
- Every `href` must start with `https://bailey-forbes.com/home/`. Event ids must match
  the same pattern as `/send`. `note` becomes the "From Bailey" block (plain text) and is
  left out when empty. `resume: true` adds a link to the résumé PDF.
- The Worker reads existing broadcasts named `Experience update`, skips events one of them
  announced (the name carries a short hash per event), reuses a draft for exactly the
  remaining events, and otherwise creates one broadcast per role (to that role's topic)
  and one for figures and role-less events (to the `experience` topic), and sends them. A
  role without a topic is skipped and listed in `skipped`.
  The answer has the same shape as `/send`: `message`, `sent`, `skipped`, `broadcasts`.
- The email is built by `email/experience.mjs` from the shared parts: the first six events
  get a story each, any others a one-line entry. The footer is the broadcast footer: manage
  link, Resend's unsubscribe placeholder (in HTML and text) and, when
  `NEWSLETTER_POSTAL_ADDRESS` is set, the postal address, as in update emails.
- It sends only to role topics and the topic `experience` in `NEWSLETTER_TOPICS`. With
  none of them set, or figures to send while `experience` is unset, the route answers 503
  "Experience updates are not available yet." and sends nothing: a broadcast without
  `topic_id` would go to the whole segment.

Setup: in Resend, create a topic "Experience updates" with default subscription
**Opt-out**. The default cannot be changed later, and an Opt-in topic would put every
existing contact on the list. Then add its id to `NEWSLETTER_TOPICS` as `experience` and
redeploy.

### Before the first experience send (owner checks)

- **Broadcast names.** A broadcast is named `Experience update` plus 12 characters per event,
  so 50 events make a name of about 670 characters. Resend documents no limit for broadcast
  names. Before the first real use, create one throwaway broadcast with a name that long; if
  Resend refuses it, lower the event cap in `MAX_EXPERIENCE_EVENTS`. Never shorten the name
  itself: the Worker reads the event keys back from it to avoid sending twice.
- **Size.** The email shows six full stories and folds the rest into one line each. Ordinary
  edits stay far below Gmail's roughly 102 KB limit; fifty roles with the longest allowed
  bullets could pass it, and the end of such a message would be clipped.
- **Drafts.** The Worker only creates drafts with a topic. Do not make a draft named
  `Experience update ...` by hand in Resend, because a reused draft is sent as it stands.
- **Unsubscribe.** What Resend's unsubscribe link does for a topic-scoped broadcast is not
  documented. Test it with a throwaway address: if it removes the whole contact, the
  Worker's webhook deletes the contact, project updates included.
- **Existing readers.** Nobody is added to the experience topic by this release. Whether to
  tell existing subscribers about the new option is yours to decide.

## Sending one email by API

`POST /api/newsletter/email` sends the `message` or `welcome` template to one address.
It needs the same bearer token as the send route, so it is for the owner and the sync,
never for the public site:

```bash
curl -X POST https://portfolio-newsletter.<account>.workers.dev/api/newsletter/email \
  -H "Authorization: Bearer $NEWSLETTER_SEND_TOKEN" -H 'Content-Type: application/json' \
  -d '{"to":"you@example.com","template":"message","subject":"Message from claude","variables":{"MESSAGE":"Hello."}}'
```

Only declared variables are accepted (strings, 2,000 characters at most), and required
ones must be present. The confirmation template cannot be sent this way.

## Setup (owner steps, in order)

1. In Resend, verify the sending domain if it is not already. `NEWSLETTER_FROM` in
   `wrangler.jsonc` must be on that domain. Create an API key for this Worker with full
   access: it reads and writes contacts and broadcasts, which a sending-only key cannot.
   The contact form's key can stay as it is.
2. In Resend, create a segment (for example "Project updates") and put its id in
   `NEWSLETTER_SEGMENT_ID` in `wrangler.jsonc`. The id is not a secret. The account's
   default segment works too, but then every contact in it gets the updates. Then create
   one topic per project that ships releases (Topics, default subscription Opt-in, which
   cannot be changed later) and list them in `NEWSLETTER_TOPICS` as project id to topic
   id. Until at least one is listed, sign-ups and sends answer 503. Experience updates
   use one more topic, created with default subscription Opt-out and listed under the key
   `experience` (see "Choosing what to receive"), and one Opt-out topic per role (see
   "Role topics and the choice block"); leave each out until it exists.
3. Optionally, set the unsubscribe page's title, colours and logo under Resend's
   unsubscribe page settings.
4. In the Turnstile widget for bailey-forbes.com, nothing changes: the page renders one
   widget for both forms, with the contact form's site key and action `contact`.
5. In Resend, open Webhooks and add an endpoint with the URL
   `https://portfolio-newsletter.dx8tsbf5gq.workers.dev/api/newsletter/resend-events` and
   the event `contact.updated`, then copy its signing secret (it starts with `whsec_`) for
   the last command below. It deletes unsubscribed addresses; until its secret is set, the
   route answers 503 and unsubscribed contacts stay in Resend, marked unsubscribed. Then
   set the secrets (each prompts for its value; never put one in a file):
   ```bash
   npx wrangler secret put TURNSTILE_SECRET --config newsletter-worker/wrangler.jsonc
   npx wrangler secret put RESEND_API_KEY --config newsletter-worker/wrangler.jsonc          # the full-access key from step 1
   npx wrangler secret put NEWSLETTER_CONFIRM_KEY --config newsletter-worker/wrangler.jsonc  # 32+ random bytes
   npx wrangler secret put NEWSLETTER_SEND_TOKEN --config newsletter-worker/wrangler.jsonc   # 32+ random bytes
   npx wrangler secret put RESEND_WEBHOOK_SECRET --config newsletter-worker/wrangler.jsonc   # the whsec_ secret from this step
   ```
6. Validate and deploy:
   ```bash
   node --test "newsletter-worker/tests/*.test.mjs"
   node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config newsletter-worker/wrangler.jsonc
   node node_modules/wrangler/bin/wrangler.js deploy --config newsletter-worker/wrangler.jsonc
   ```
7. In this repository's GitHub settings, add the variable `NEWSLETTER_SEND_URL`
   (`https://portfolio-newsletter.dx8tsbf5gq.workers.dev/api/newsletter/send`) and the
   secret `NEWSLETTER_SEND_TOKEN` (the same value as step 5).
8. Set `NEWSLETTER_API` in `src/newsletter-api.ts` to the Worker's origin to show the form
   and the contact form's opt-in box.
9. Optionally, publish the templates to Resend and turn on `NEWSLETTER_RESEND_TEMPLATES`
   (see "Email templates" above).

The two halves turn on separately. Step 7 (the send URL and token) lets the sync send;
without it the sync only lists what it would announce. Step 8 (`NEWSLETTER_API`) shows the
form and the contact form's opt-in box; without it they stay hidden. Either can be done
while the other is not. Rotating `NEWSLETTER_CONFIRM_KEY` invalidates outstanding
confirmation links and existing preferences links (purpose `m`). Subscribers stay
subscribed, but their preferences links stop working.

The send route checks Resend for a broadcast before it makes one, but two requests
running at the same moment could both make one. The sync runs one at a time (its
workflow's concurrency group), so do not send by hand to `/api/newsletter/send` while a
sync is running.

## Resend limits and sending by hand

On Resend's free plan (as listed on resend.com/pricing, read 2026-12-03), marketing
covers 1,000 contacts and 3 segments with no cap on broadcasts, and transactional email
is 100 a day and 3,000 a month. Broadcasts count against the contact limit only. The
confirmation and welcome emails are transactional, so they share the daily limit with
anything else sent from the same Resend account, such as the contact form.

Resend's older Audiences API (`audienceId`) is deprecated; audiences are now segments,
which is what this Worker uses.

Updates are sent automatically by the sync. A broadcast can also be written and sent by
hand in Resend's dashboard to the same segment. Add the editor's unsubscribe footer
(Resend does not add one on its own) and send a test to yourself first. A hand-sent broadcast is not named "Project update ...", so the
sync never treats it as an announcement of a project event.

## What it stores

Nothing in Cloudflare. At Resend: a contact (the address) in one segment, with its
project, experience and role topic choices, created only
after the confirmation press and deleted when it unsubscribes (setup step 5), the broadcasts
sent, and the confirmation and welcome emails in Resend's email log, which deleting the
contact does not clear. Broadcast
names carry short hashes of event ids, never addresses. Deleting the segment or a contact
in Resend removes it.
