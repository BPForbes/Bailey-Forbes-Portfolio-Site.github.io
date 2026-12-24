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
- `whatif.ts` is the "What if" demo's page. `whatif-project.ts` (what is read, left out and sent) and `whatif-sprint.ts` (the plan's rules and the scripted sprint) are pure and shared with `demo-worker/`; `whatif-source.ts` reads the link or folder. Text from a project or a model goes in with `textContent` only. `whatif-languages.ts` is copied from the tool's `languages.json` at the commit named on the page: update them together.
- Tests in `tests/` run against `modules/` in Node, with no DOM. A module they import must load without one. `prefersReducedMotion()` in `display.ts` is the model: it checks for a missing `document` and `matchMedia`.
- Do not add a runtime dependency without a reason the bundle cannot avoid. The commit-body chunk is already large and must stay lazy-loaded.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](../AGENTS.md): TypeScript sources and the build
- [`DESIGN.md`](../DESIGN.md): design rules the components must follow
- [`demo-worker/AGENTS.md`](../demo-worker/AGENTS.md): the demo API, which shares the "What if" rules
- [`docs/agents/multi-repo.md`](../docs/agents/multi-repo.md): src/apps.ts holds the lab origins from other repositories
- [`projects/AGENTS.md`](../projects/AGENTS.md): the lab mounts and origins that pages use
- [`src/CLAUDE.md`](CLAUDE.md): Claude Code imports this file
