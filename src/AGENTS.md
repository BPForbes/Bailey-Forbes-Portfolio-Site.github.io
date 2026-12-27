# AGENTS.md — TypeScript sources

Everything here is compiled by `tsc` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`) and bundled by `tools/build.mjs` into `js/`. The emitted `modules/` copy is what `npm test` imports, so rebuild after any change here and commit the regenerated `modules/`.

## Rules for this folder

- Entry points are `site.ts` (every page), `contact.ts` and `newsletter.ts` (the home page's forms) and `whatif.ts` (the DevOps team page's demo). `page-motion.ts` is built apart, as a classic script for the `<head>`. A new behaviour goes in its own module and is called from `site.ts`.
- `projectMetadata.ts` merges curated data with generated data. Generated data wins for repository facts; curated copy wins for prose.
- `display.ts` owns the Display preferences. Its boot script, in `tools/page-shell.mjs`, must do what `applyPrefs()` does, or the page flashes. Scripts that animate ask `prefersReducedMotion()`, never the media query alone.
- `topics.ts` holds the topic list and the filter. Its exports other than `mountTopicFilters()`, `mountCarriedFilter()`, `applySelection()` and `collectGroups()` change nothing on the page, so the tests import them. A new topic needs evidence (see `DESIGN.md` B4) and a chip that uses it; the tests fail on a topic nobody uses.
- The filter control exists only on home. `topics-carry.ts` carries its selection as `?topics=` on every same-origin link (`withTopics` is pure; `carryLinks` rewrites the page), and `mountCarriedFilter()` in `topics.ts` lets a page without the control, the projects index, follow the query with its `role=status` banner. Keep the selection in the URL: nothing is stored on the device. `mountTopicCarry()` must run in `site.ts` before the nav sheet clones the links, or the menu's copies lose the query.
- `newsletter-mirror.ts` holds the pure state for the newsletter's own "Newsletter topics" boxes: they copy the filter until the reader edits one, and "Match my filter" copies it again. Its "Projects" boxes are separate: `projectChoice()` adds the projects ticked by name to those the topics match, and they never follow the filter. Newsletter code (`newsletter.ts`, `newsletter-mirror.ts`) only listens to `topicfilterchange`; it never dispatches it, never writes `?topics=`, and never changes the filter.
- `sheet.ts` is the one way a menu opens over the page: a native modal `<dialog>`, a bottom sheet on a phone and a side sheet on a wide screen, shaped by CSS. A new menu uses `createSheet()`; do not hand-build a popover. Dragging to dismiss is a shortcut only: keep the close button and Escape.
- `picker.ts` runs every set of radio buttons that opens a panel. The stylesheet decides which panel shows (`:has(:checked)`), so a choice works before the script loads; the script says which side a panel waits on, keeps a tapped row still on a phone, opens the panel an address points into, and closes the others with `hidden="until-found"`, so the browser's own search still finds what is in them.
- `keep-open.ts` writes what is open into the page's own history entry, and puts it back before the first paint on Back and reload. The radio buttons say `autocomplete="off"` for that reason. Anything else that calls `history.replaceState()` passes `history.state` on.
- `address.ts` finds the part of a page an address names and scrolls to where it belongs. In `site.ts`, `holdPart()` runs first and the function it returns runs last: script puts things in above that part, and it has to stay where the visitor sees it.
- `rocket.ts` flies the career's rocket and plots its constellation, and nothing else: the stops are radio buttons and the stylesheet opens them. `createFlight()` is the one loop that owns the rocket's position; `onLine()` says how far across it is.
- `ship.ts` flies the rocket between the places on home along the paths in `home/index.html`. `stars.ts` draws the real sky from `star-catalogue.ts`; mark what holds words with `data-clear`. `star-map.ts` is the menu: a new place or project goes into its list.
- `warp.ts` is the jump, shared by `jump.ts` (inside home) and `page-motion.ts` (between pages). What a jump lands on carries `data-world`: a project's id on every drawing of its planet, or the id of the section. `warp.ts` is in the `<head>` script too, so it must stay small.
- `journey.ts` (pure) works out what a move between two pages was, and `page-motion.ts` names the heading and picture that travel. It must stay small and must not import anything that needs the page: it runs before the first paint.
- Motion ends in its final state when reduced motion is on, and never hides content without script. Only `ship.ts` ties an animation to the scroll position, through the browser's view timeline and never a scroll listener, and only for the rocket between the places on home: nothing with words, and nothing that changes a height, follows the scroll. Something heavy from another site starts through `whenNear()` in `near.ts`.
- `objects/` holds the moving objects (`<div data-object="keys">`). `stage.ts` is the clock, the springs, the holding and the Pause button; each object is one `ObjectKind` listed in `index.ts`, and its rules are in a file with no DOM so they can be tested. An object moves at a fixed step, and with reduced motion everything a visitor starts must come to rest within three seconds of steps. What moves by itself never writes to the note below it, which is read aloud. Show only what the project's own code does.
- `whatif.ts` runs the DevOps team page's board and switches it from the sample to a visitor's project. `whatif-source.ts` reads the link or folder; `whatif-project.ts` says what is read and what is left out as a possible secret; `whatif-sprint.ts` holds the board's rules and the scripted sprint. All but the first two are pure. A project's names are untrusted: they go in with `textContent` only.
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
