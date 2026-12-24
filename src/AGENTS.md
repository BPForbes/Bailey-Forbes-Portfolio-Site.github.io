# AGENTS.md — TypeScript sources

Everything here is compiled by `tsc` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`) and bundled by `tools/build.mjs` into `js/`. The emitted `modules/` copy is what `npm test` imports, so rebuild after any change here and commit the regenerated `modules/`.

## Rules for this folder

- Entry points are `site.ts` (every page), `contact.ts` and `newsletter.ts` (the home page's forms) and `whatif.ts` (the DevOps team page's demo). A new behaviour goes in its own module and is called from `site.ts`, and it must run after `mountRepositoryFacts()`, so the counters count to the synced figures and not to the HTML fallbacks.
- `projectMetadata.ts` merges curated data with generated data. Generated data wins for repository facts; curated copy wins for prose.
- `display.ts` owns the Display preferences. Its boot script in every page's `<head>` must match `applyPrefs()`, or the page flashes. Scripts that animate ask `prefersReducedMotion()`, never the media query alone.
- `topics.ts` holds the topic list and the filter. Its exports other than `mountTopicFilters()` and `mountCarriedFilter()` are pure, so the tests import them. A new topic needs evidence (see `DESIGN.md` B4) and a chip that uses it; the tests fail on a topic nobody uses.
- The filter control exists only on home. `topics-carry.ts` carries its selection as `?topics=` on every same-origin link (`withTopics` is pure; `carryLinks` rewrites the page), and `mountCarriedFilter()` in `topics.ts` lets a page without the control, the projects index, follow the query with its `role=status` banner. Keep the selection in the URL: nothing is stored on the device. `mountTopicCarry()` must run in `site.ts` before the nav sheet clones the links, or the menu's copies lose the query.
- `newsletter-mirror.ts` holds the pure state for the newsletter's own "Newsletter topics" boxes: they copy the filter until the reader edits one, and "Match my filter" copies it again. Newsletter code (`newsletter.ts`, `newsletter-mirror.ts`) only listens to `topicfilterchange`; it never dispatches it, never writes `?topics=`, and never changes the filter.
- `sheet.ts` is the one way a menu opens over the page: a native modal `<dialog>`, a bottom sheet on a phone and a side sheet on a wide screen, shaped by CSS. A new menu uses `createSheet()`; do not hand-build a popover. Dragging to dismiss is a shortcut only: keep the close button and Escape.
- `story.ts` is motion. Every effect must end in its final state when reduced motion is on, and must not hide content without script. Effects replay: a new one goes through `observeReplay()` so it runs on every entry, up and down, and resets only once well off screen.
- `whatif.ts` runs the DevOps team page's board and switches it from the sample to a visitor's project. `whatif-source.ts` reads the link or folder; `whatif-project.ts` says what is read and what is left out as a possible secret; `whatif-sprint.ts` holds the board's rules and its two sprints; `whatif-change.ts` picks the code, reads the model's rewrite and makes the before-and-after; `whatif-team.ts` holds the prompts. All but the first two are pure.
- The model is WebLLM in the visitor's browser. `whatif-worker.ts` is the only module that imports `@mlc-ai/web-llm`, and it is its own bundle (about 6 MB), so nothing of it loads until the visitor presses for a model. Keep it that way. A project's text, the request and the model's answers are untrusted: they go in with `textContent` only, the model has no tools, and nothing it writes is run. Before naming another model, check its licence and WebLLM's memory figure. `whatif-host.ts` holds the two addresses its files come from: a GitHub Pages site of the owner's, and Hugging Face when that fails. Give a changed model a new address there, because a browser keeps the files it has by address.
- `whatif-languages.ts` is copied from the tool's `languages.json` at the commit named on the page: update them together.
- Tests in `tests/` run against `modules/` in Node, with no DOM. A module they import must load without one. `prefersReducedMotion()` in `display.ts` is the model: it checks for a missing `document` and `matchMedia`.
- Do not add a runtime dependency without a reason the bundle cannot avoid. The commit-body chunk is already large and must stay lazy-loaded.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](../AGENTS.md): TypeScript sources and the build
- [`DESIGN.md`](../DESIGN.md): design rules the components must follow
- [`docs/agents/multi-repo.md`](../docs/agents/multi-repo.md): src/apps.ts holds the lab origins from other repositories
- [`projects/AGENTS.md`](../projects/AGENTS.md): the lab mounts and origins that pages use
- [`src/CLAUDE.md`](CLAUDE.md): Claude Code imports this file
