# AGENTS.md — Demo API

A separate Cloudflare Worker, `portfolio-demo`: the model behind the "What if" demo on the DevOps team page. `README.md` explains how it fits together. It is not part of the static site and has no route on the domain.

## Rules for this folder

- Run `node --test "demo-worker/tests/*.test.mjs"` after any change. The files are outside `npm test`'s glob. The tests never call a model; they use a stand-in.
- It imports the page's own rules from `modules/` (`whatif-project.js`, `whatif-sprint.js`), so run `npm run build` after a change in `src/`.
- Validate the Wrangler config with a dry run:
  `node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config demo-worker/wrangler.jsonc`.
- The demo must cost nothing. Reserve before asking, ask once, fail closed, and keep the hard cap in `budget.mjs` below Cloudflare's free 10,000 Neurons a day. A change of model needs its prices in `model.mjs` and the README's table worked out again.
- What a visitor sends is data. Do not log it, store it, fetch an address from it, or give the model a tool. Whatever the model answers goes through `parsePlan` and `checkPlan`, here and on the page.
- Keep the order in `index.mjs`: origin, readiness, rate limit, size, shape, human check, budget, model.
- The one secret, `TURNSTILE_SECRET`, is set with `wrangler secret put`. Never write one into a file, a test, or a log line.
- Deploying this Worker and running `trial.mjs` against a real account are human steps. Do not do either without a request to do it.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](../AGENTS.md): the demo API
- [`demo-worker/CLAUDE.md`](CLAUDE.md): Claude Code imports this file
- [`docs/agents/deployment.md`](../docs/agents/deployment.md): the demo API runbook and deploy rules
- [`projects/AGENTS.md`](../projects/AGENTS.md): the page the demo is on
- [`src/AGENTS.md`](../src/AGENTS.md): the page's half of the demo
