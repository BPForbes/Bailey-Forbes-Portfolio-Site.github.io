# Portfolio demo API

The model behind the "What if" demo on the DevOps team page. Until it is deployed and named in
`src/whatif-api.ts`, the page works without it: every sprint follows the script, and nothing
leaves the visitor's browser.

## What it does

1. The visitor's browser reads the project (`src/whatif-source.ts`): a public GitHub, GitLab.com or
   Bitbucket repository through the host's own API, or a folder from their computer. It writes nothing.
2. When the visitor presses "Run the sprint", the page sends a small snapshot: up to 160 file names,
   the start of the README and of up to four manifests. Files that may hold secrets are never opened,
   named or sent, and keys, passwords and email addresses it recognises are removed from the texts.
   The page shows the exact text first.
3. This Worker cleans the snapshot again, checks Turnstile (action `what-if`, exact hostnames) and a
   per-address rate limit, books the run in the day's budget, and asks the model once.
4. The answer is cut to size and walked across the tool's own goal board. A plan the board does not
   allow is not shown. The page runs the same check and says how many moves were refused.
5. Whenever there is no plan (used up, no human check, model down, unusable answer), the page says why
   and plays the scripted sprint.

Nothing from a visitor is stored or logged. The budget's one record is a date and two numbers.

## Cost

The model is `@cf/google/gemma-4-26b-a4b-it` on Workers AI. Cloudflare gives every account 10,000
Neurons a day free, on both the Free and the Paid plan, starting again at 00:00 UTC
([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), read 24 Dec 2026). On the
Free plan, requests past that fail. On the Paid plan they are billed.

| | Neurons |
|---|---|
| The most one run can cost, reserved before it starts | about 110 to 255 |
| A typical run, estimated from about 4,000 tokens in and 2,000 out | about 90 |
| The demo's share of a day, `DAILY_NEURONS` | 5,000 |

So a day holds about 50 typical runs, and never fewer than 19. The estimate has not been checked
against a real run; `trial.mjs` prints the real figure. `budget.mjs` never lets the demo pass 8,000 a day,
whatever `DAILY_NEURONS` says, and it reserves before it asks, so runs that overlap cannot pass the cap
together. It counts only this demo. On the Paid plan, anything else in the account that uses Workers AI
draws on the same free 10,000, so lower the cap if that is ever more than half of it.

The counter is a SQLite-backed Durable Object, which the Free plan includes. Turnstile is free.

## Try the model

This runs on your own computer, before anything is deployed, and uses the same prompt and checks:

```bash
npm ci && npm run build
node demo-worker/trial.mjs ../some-project --show   # prints what would be sent, sends nothing
node demo-worker/trial.mjs ../some-project          # one real run
```

The real run reads two variables from the environment: `CLOUDFLARE_ACCOUNT_ID`, and
`CLOUDFLARE_API_TOKEN`, a token made in the Cloudflare dashboard (Workers AI, Use REST API). Never put
either in a file here. The trial is outside the demo's own cap, at about 90 Neurons a run.

## Set it up

All of these are owner steps.

1. Deploy: `npx wrangler deploy --config demo-worker/wrangler.jsonc`.
2. Give it the Turnstile secret of the widget the email forms already use:
   `npx wrangler secret put TURNSTILE_SECRET --config demo-worker/wrangler.jsonc`.
3. Put the Worker's address in `WHATIF_API` (`src/whatif-api.ts`), rebuild and commit.

To switch the model off, set `DAILY_NEURONS` to 0 and deploy, or empty `WHATIF_API`.

## Known limits

- One visitor can use several of a day's runs: the rate limit is three a minute, and counting per person
  would mean storing something about them.
- A README can try to steer the plan. The model has no tools and sees only what that visitor sent, and
  its answer is shown as plain text without links, so the most it can do is write a strange plan.
- The check for secrets goes by file names and common key formats. It can miss one, which is why the page
  shows what will be sent and offers the script, which sends nothing.
