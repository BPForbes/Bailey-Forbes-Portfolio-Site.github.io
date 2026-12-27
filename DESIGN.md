# DESIGN.md — Rules for Reducing AI Slop in UI/UX

Research date: 2026-09-15.

## Purpose and use

Build interfaces that have a clear purpose, a coherent identity, and complete
behavior. In this document, AI slop means generic, weakly justified,
inconsistent, or unfinished design produced without enough attention to users
and context. It is a description of output quality, not proof that an interface
was made by AI.

Use this file as project guidance for designers and coding agents. Fill in the
project brief below; reuse an existing design system when one exists. Explicit
project requirements take precedence over aesthetic defaults here. Record
exceptions with a reason and a way to evaluate them.

MUST is an acceptance requirement under this guide. SHOULD is a default that can
be changed for a documented reason. MAY is optional. These labels express this
guide's policy; they do not turn preferences into external standards.

## What the research supports

- Give the model curated knowledge of users, tasks, constraints, and the
  product's design language. A generic request lacks the context needed to
  produce a suitable interface. NN/G: UX-Context Design
- Evaluate output while it is being built. A functioning demo can still create
  confusion, excess features, and UX debt. NN/G: The Custodial Era of UX
- Specify typography, color, and visual direction instead of asking for
  something merely "modern." Anthropic demonstrates how targeted guidance
  changes generated designs; its examples are practitioner demonstrations, not
  universal evidence of usability gains. Anthropic: Improving frontend design
  through Skills
- Use reusable patterns with contextual guidance. Component and page templates
  provide a starting structure that still needs adaptation. GOV.UK patterns,
  USWDS templates

Synthesis: Better context, fewer arbitrary decisions, and observed task
performance are more useful than a blacklist of visual trends. The detailed
workflow, defaults, and review gates below are an original practical synthesis.
They are not a scientifically validated "slop score."

## 1. Establish the project brief

**R01 — MUST define the task before the layout.** Identify the primary user,
what they are trying to accomplish, the information they need, and what
successful completion looks like. If evidence is missing, mark an assumption;
never invent interviews or user preferences.

**R02 — MUST inspect the existing product before changing its style.** Read its
tokens, shared components, content conventions, and representative screens.
Extend the established system unless a redesign is requested or a specific
defect requires change.

**R03 — SHOULD select references by purpose.** Use two or three references,
explaining what each contributes: typography, navigation, density, imagery, or
interaction. Do not merge unrelated styles or copy another product's branding.

**R04 — MUST translate adjectives into decisions.** Replace "premium," "clean,"
and "futuristic" with choices that someone can implement and review. Example:
"Use a restrained palette, left-aligned reading areas, compact metadata, and
real product screenshots."

Fill this in before generating a new interface. For a small edit, update only
the relevant fields.

```yaml
product: "bailey-forbes.com — Bailey Forbes' engineering portfolio (static site, GitHub Pages)"
screen_or_flow: "Whole site: /home/, /projects/, the seven /projects/<id>/ write-ups, 404"
primary_user: "A hiring engineer or engineering manager evaluating Bailey for a security or software role"
primary_task: "Judge the depth and durability of the work, then get in touch"
success_condition: >
  Within the first screen the visitor knows who this is, what he does and where;
  within two clicks they are reading a project write-up with its real timeline
  or running the live QPU / Flinstone / KeyQuorum lab; contact details are reachable from
  every page footer.
evidence_and_known_constraints:
  - "Copy is sourced from Bailey's résumé and public git history on github.com/BPForbes (curated entries compiled 26 Sep 2026; generated facts refreshed by the sync). Numbers on the page must trace back to one of those."
  - "Static hosting: no server, no analytics, no build step beyond `tsc` and esbuild. All behavior is client-side."
  - "The QPU, Flinstone and KeyQuorum labs are third-party-origin iframes from bpforbes.github.io; Flinstone additionally needs cross-origin isolation and may legitimately fail to attach."
  - "KeyQuorum's lab is a WebAssembly build of the crate's own quorum, custody and delivery code, published to bpforbes.github.io; its seeded users, mock USB drives and passphrases are synthetic and public."
assumptions_to_validate:
  - "Recruiters skim the home page before opening any project page. Not measured — no analytics on this site."
  - "Visitors arrive on desktop more often than mobile. Not measured."
content_source: "home/index.html, projects/**/index.html (hand-authored); timeline events from src/data.ts and the sync; language splits from the sync, and from src/data.ts where there is none"
existing_components_and_tokens:
  - "css/styles.css — the single stylesheet and the token layer (:root)"
  - "tools/page-shell.mjs — the shared <head>, header and footer, written into every page's HTML"
  - "src/site.ts — starts every behaviour: the radio-button panels, the rocket, the timelines, the decks, the language charts"
  - "src/guestWindow.ts — the live-lab guest window (titlebar, dock, stage, states)"
  - "Components: .btn, .section-head, .picker with .choices and .panel, .flight with .stop, .ledger-row, .chip, .stat-list, .spec-list, .deck with .note-card, .transcript, .guest-window, .sheet, .disclosure, .breadcrumb. Part B3 says which to use when"
visual_direction: >
  A SPACE JOURNEY, DRAWN FLAT (2026-12-27). The home page is one trip, told by
  scrolling: home orbit, seven planets, the career as a constellation, a station
  with the skills, the moon, and a ground station to write from. Between the
  places it is night; each place is a plain white ground (blue-black in the dark
  theme) with a round horizon, and there the page is as clean as before: one
  typeface (Archivo), one blue accent, ink for the filled button, space instead
  of boxes. Everything in the sky is drawn like the site's other objects, in
  flat colour with one outline and one shaded side, and says something true: a
  planet shows what its project is, and the stars are the real sky over
  Sellersburg. A rocket covers the way as you scroll. Whoever is in a hurry
  jumps from the star map through hyperspace. All of it collapses to the final
  state under reduced motion or the Display control.
  Over that page lies one 3D scene of the same places (2026-12-27), with a
  rocket the visitor flies freely. It is the first thing a visitor meets where
  the device can draw it; the page under it stays whole and one press away.
references:
  - url: "https://www.jpmorganchase.com/"
    borrow: "The clean Fortune 500 page: one flat ground, one accent, a large plain headline, few words a screen, nothing boxed. Its history page: eras on a thin line, one open at a time"
    avoid: "Its brand, its typefaces and its copper"
  - url: "https://developer.chrome.com/docs/modern-web-guidance"
    borrow: "Google's current front-end guidance: native radio buttons and dialogs, view transitions, container queries, self-hosted fonts with a fitted fallback, 24 px targets and 44 px under a finger"
    avoid: "Anything without a fallback in a browser that does not have it yet"
  - url: "https://design-system.service.gov.uk/patterns/"
    borrow: "Task-first page order and plain outcome-named actions"
    avoid: "GOV.UK's identity, typeface and full-width banner chrome"
  - url: "https://designsystem.digital.gov/templates/"
    borrow: "The documentation-page shape: short hero, then body content with a clear single column of prose"
    avoid: "Government branding and the agency masthead"
  - url: "https://www.nngroup.com/videos/homepage-design-mistakes/"
    borrow: "Avoid false floors; keep scrolling cues and hierarchy legible"
    avoid: "Nothing visual — this is a review heuristic, not a style source"
primary_action: "Home: 'View projects'. Project page: its live lab; without one, the sprint (DevOps), the project's own repository (Homework Central) or its timeline (EMR)."
secondary_actions:
  - "Home: 'Download résumé'"
  - "Project page: 'Jump to the timeline', a plain link beside the buttons, wherever the timeline has more than one entry"
  - "Every page: contact links in the footer"
required_states:
  - "Live lab: not started, connecting, loaded-without-handshake, attached, could-not-attach (with retry and open-in-new-tab), minimized"
  - "Timeline: populated, and empty when a project has no compiled entries"
  - "404, with a full list of the site's real pages"
target_devices_and_input_methods:
  - "Desktop pointer + keyboard (primary)"
  - "Phone touch, 320 CSS px and up, portrait and landscape"
  - "Screen reader over the same DOM; no separate mobile markup"
performance_constraints:
  - "Static files on GitHub Pages; no render-blocking JS (site.js is type=module, deferred by default)"
  - "One typeface in three widths, about 62 KB in all, served from the site"
  - "Pictures carry explicit width/height, so nothing shifts"
  - "Labs, captures and the forms' robot check load when the visitor is near them"
  - "The 3D scene (three.js, about 165 KB compressed) loads after the page, and not at all where it cannot be drawn. With reduced motion or saved data it waits for its button"
out_of_scope:
  - "Any CMS, comment system, or analytics"
  - "Rewriting the project prose — copy changes here are limited to control labels, state messages, and source attribution"
```

## 2. Make layout reflect information

**R05 — MUST make purpose and the next action apparent.** The first meaningful
viewport should explain what the page is for. In a tool, prioritize the task
area; in a portfolio, prioritize evidence of work; in a service, prioritize the
user's next step.

**R06 — SHOULD establish one dominant action per task region.** Secondary
actions must remain discoverable but quieter. Destructive actions need
separation and proportionate protection. Do not make every button visually
primary.

**R07 — MUST choose containers by content relationships.** Use tables for
comparing repeated fields, lists for scanning items, and cards for discrete
summaries or destinations. Do not wrap every heading, paragraph, or metric in a
rounded rectangle.

**R08 — SHOULD use a repeatable alignment and spacing system.** Choose content
widths and a spacing scale; give closely related items less separation than
unrelated sections. Avoid one-off offsets used to patch an incoherent layout.

**R09 — MUST preserve familiar navigation.** Use meaningful destinations,
recognizable controls, current-location cues, and predictable back behavior.
Visual originality must not make navigation an unexplained puzzle.

**R10 — MUST make continued content discoverable.** Avoid a full-screen
composition that looks like the page has ended when important content follows.
Test normal scrolling, sticky elements, and nested scroll areas. NN/G's homepage
video specifically highlights false floors, scrolling cues, and hierarchy.
Homepage Design: 4 Common Mistakes

## 3. Create a coherent visual identity

**R11 — SHOULD choose a small set of recognizable characteristics.** Examples
include a particular editorial type treatment, domain-specific illustrations, or
a consistent technical annotation style. Repeat those characteristics with
restraint; do not invent a new visual theme for each section.

**R12 — MUST assign visual tokens semantic roles.** Define background, surface,
text, muted text, border, action, focus, success, warning, and error roles. Also
define typography, spacing, radii, elevation, and motion. Reuse tokens rather
than approximating colors and dimensions screen by screen.

**R13 — SHOULD limit typography before adding decoration.** Start with one
reading family and, if useful, one display family. Reserve monospace for content
where it helps. Define heading levels, body text, labels, and metadata. Test
long headings, real names, punctuation, and font fallbacks.

**R14 — MUST justify visual effects.** A gradient, glow, blur, glass surface,
illustration, or large hero must support hierarchy, context, feedback, or an
established brand direction. Remove effects that compete with content or make
text harder to read.

**R15 — MUST use authentic evidence.** Prefer actual product screenshots,
meaningful diagrams, and relevant imagery. Never fabricate testimonials,
customer logos, usage counts, awards, or performance claims. Clearly identify
sample data in demonstrations.

Common fonts, purple palettes, rounded cards, and minimalist layouts are not
inherently poor design. Anthropic's anti-generic prompt includes strong
aesthetic exclusions; this guide deliberately treats those as optional creative
direction rather than universal bans. Changing a font alone does not establish
good UX.

## 4. Write content that belongs to the product

**R16 — MUST use realistic content before judging the design.** Include
representative long and short titles, empty values, plausible record counts, and
actual terminology. A layout that only works with three equal-length placeholder
cards is unfinished.

**R17 — MUST label actions by outcome.** Prefer "Upload file," "Save changes,"
or "Open documentation" over repeated "Explore," "Learn more," or "Get started"
when a specific destination or action is known.

**R18 — SHOULD remove unsupported promotional language.** Replace "Unlock
seamless next-generation productivity" with what the product actually does. Keep
explanations that help decisions; do not shorten instructions merely to make a
screenshot look cleaner.

**R19 — MUST make feedback useful.** Error messages should identify the problem
and a recovery action where known. Empty states should explain the absence and
an appropriate next step. Do not blame the user or report success before the
operation succeeds.

## 5. Design complete behavior

**R20 — MUST define relevant states before calling a feature complete.** Cover
initial, loading, populated, empty, no-results, validation error, service
failure, success, and unavailable or permission-restricted states where
applicable. Mark irrelevant states as such rather than creating unnecessary
screens.

**R21 — MUST connect every visible control to real behavior.** Links navigate to
valid destinations; buttons perform their stated action. Search and filters
change results. A clearly labeled prototype may simulate behavior, but
production must not silently retain fake controls.

**R22 — MUST protect continuity.** Preserve entered data after recoverable
errors. Explain consequential actions before commitment. Provide undo where
feasible; use confirmation when consequences justify it. Do not add confirmation
dialogs to every routine action.

**R23 — SHOULD show actual operation status.** Prevent accidental duplicate
submissions, acknowledge input promptly, and offer cancellation for suitable
long-running tasks. Never invent completion percentages or use a success toast
to conceal a failed request.

**R24 — MUST design for the actual input methods and screen sizes.** Keep
essential actions available without hover. Check long content, open menus, the
on-screen keyboard, portrait and landscape layouts, and zoom. Avoid unintended
page-wide horizontal overflow.

## 6. Accessibility requirements

**R25 — MUST target WCAG 2.2 AA and verify applicable criteria.** This is a
project quality target, not a claim of legal compliance. Key checks include:

- Normal text contrast of at least 4.5:1; large text at least 3:1. Applicable
  non-text controls and graphics require 3:1.
- Keyboard operation, visible focus, and focus that is not entirely obscured.
- Accessible names, meaningful structure, labels, and programmatically exposed
  states.
- Errors and status conveyed beyond color alone.
- Text resizing to 200% and reflow at 320 CSS pixels, subject to the criteria's
  exceptions.
- Pointer targets at least 24 × 24 CSS pixels or an allowed exception, including
  qualifying spacing. Prefer 44 × 44 for primary touch controls as this guide's
  usability default.

These are selected checks, not the full standard. W3C WCAG 2.2 Quick Reference

**R26 — MUST review with both automation and manual interaction.** Check
keyboard navigation and representative assistive-technology use; an automated
score alone does not establish accessibility. Respect reduced-motion preferences
and provide a usable static alternative to decorative movement.

## 7. Motion and performance

**R27 — SHOULD use motion to explain change.** Animate feedback, expansion, or
spatial continuity where it helps. Avoid staggered reveals on every block,
continuous decorative motion beside reading content, scroll hijacking, and
animation that delays access to controls. A drawing without words may follow the
visitor's own scrolling, where there is nothing to read beside it (B4, the
rocket between the places). In the 3D scene everything may move while the
visitor flies, and comes to rest within seconds of arriving, beside the words.

**R28 — MUST prioritize active work over decoration.** If an interface includes
a simulation, large visualization, or other intensive task, reduce or pause
nonessential effects under load. Preserve input responsiveness and meaningful
progress. Do not claim that CSS reallocates backend CPU; backend scheduling
requires separate implementation.

**R29 — SHOULD load only what the current experience needs.** Defer heavy
optional modules, reserve image dimensions, limit font variants, and pause
off-screen animation. A decorative feature should not require an entire
rendering library without an explicit benefit.

**R30 — MUST measure performance claims.** For web delivery, use Core Web Vitals
as a starting target: LCP ≤ 2.5 s, INP ≤ 200 ms, and CLS ≤ 0.1 at the 75th
percentile of visits, evaluated separately for mobile and desktop. During
development, report laboratory conditions and results separately; a lab pass
does not establish a field pass. Google: Web Vitals

## 8. Templates: reuse structure with judgment

Select a template because its information structure fits the task. Remove
irrelevant sections, replace demonstration content, map components to project
tokens, and verify all states after customization. Record the source, version or
retrieval date, and applicable license before copying assets or code.

| Resource | Best application | Adaptation required |
|---|---|---|
| [Google Labs DESIGN.md](https://github.com/google-labs-code/design.md) | A structured description of visual identity for coding agents | Use as a format reference; add user goals, behavior, and validation. This document is a standalone rules guide, not a claim of conformance to that specification. |
| [USWDS templates](https://designsystem.digital.gov/templates/) | Documentation, landing, authentication, form, and 404 layouts | Select the matching page type and customize its composition; remove government identity elements for unrelated products. |
| [GOV.UK patterns](https://design-system.service.gov.uk/patterns/) | Questions, validation recovery, confirmation, and service flows | Read the usage guidance; adapt questions and flow to the user's context. This is a pattern library, not a decorative theme. |
| [shadcn/ui Blocks](https://ui.shadcn.com/blocks) | React dashboard, sidebar, login, and signup scaffolding | Keep useful components; replace generic metrics, content, density, and visual styling with product-specific decisions. |

Do not combine several UI kits simply to make pages look different. If an
existing project has suitable components, those are the first choice.

## 9. Quick replacement guide

These are review prompts, not blanket prohibitions.

| Warning sign | Better default | When the original can be appropriate |
|---|---|---|
| Huge abstract hero above a working tool | Put the task and necessary context first | A campaign or narrative introduction with a clear purpose |
| Identical cards for every section | Choose lists, tables, prose, or cards by information structure | Independent destinations that benefit from parallel summaries |
| Gradients, glows, and glass everywhere | Establish hierarchy with type, spacing, and restrained emphasis | A defined visual identity with tested contrast and performance |
| Dashboard statistics added to fill space | Show metrics that support a real decision | Operational monitoring with meaningful data |
| Icon-only navigation without explanation | Use text labels or a clearly understood convention | Familiar controls with accessible names and sufficient context |
| Vague CTA repeated across the page | Name the specific action or destination | An introductory action where the next step is already clear |
| A pristine empty demo | Exercise realistic content and adverse states | An intentionally labeled visual exploration |
| Constant animation beside dense content | Animate relevant changes and pause decoration | A focused visualization where movement conveys information |

## 10. Workflow for a coding agent

1. **Inspect:** Read this file, the relevant project instructions, existing UI,
   and task requirements. Identify reusable components and constraints.
2. **Specify:** Fill the relevant brief fields. For a new visual direction,
   propose two or three meaningfully different options and explain fit; do not
   generate alternatives for a tiny fix.
3. **Compose:** Build one representative screen with realistic content, clear
   hierarchy, and the primary action. Check the narrow layout early.
4. **Complete:** Implement applicable interaction states and recovery paths.
   Extend shared components across the remaining screens.
5. **Review:** Inspect rendered pages at representative widths, interact with
   the primary flow, and check accessibility and performance. Critique specific
   defects rather than asking whether it "looks professional."
6. **Refine:** Fix the largest task or comprehension problems first, then
   consistency, then decorative details. Remove elements that have no clear
   purpose.
7. **Report:** State what changed, what was actually verified, and what remains
   uncertain. Update tokens and this brief when design decisions change.

AI critique is useful for generating questions and finding inconsistencies. It
is not evidence that actual users can complete the task. Where feasible, observe
representative users performing it without coaching.

## 11. Acceptance checklist

- [ ] The primary user, task, and success condition are explicit.
- [ ] The layout gives priority to the task and relevant evidence.
- [ ] Content uses the product's real terminology and realistic lengths.
- [ ] Claims, testimonials, screenshots, and numbers have a valid source or are labeled samples.
- [ ] Typography, spacing, color, and component behavior follow the chosen system.
- [ ] Major visual choices have a product-specific reason.
- [ ] Every visible control works or is explicitly identified as a prototype limitation.
- [ ] Applicable loading, empty, error, success, and restricted states have been exercised.
- [ ] The primary flow works on narrow screens and with keyboard input.
- [ ] Accessibility checks include manual review; unresolved issues are recorded.
- [ ] Motion respects user preferences and does not obstruct work.
- [ ] Performance results include test conditions and avoid unsupported claims.
- [ ] Template boilerplate and irrelevant sections have been removed.
- [ ] The result has been inspected in a rendered environment, not only in source code.

Do not mark work complete when the main task is broken, critical content is
fabricated, or a required interaction is inaccessible. If verification is
unavailable, say precisely which checks remain unverified.

## 12. Research library: articles, videos, and format references

The video entries below were checked through their publisher pages and
summaries; full audiovisual content was not reviewed. Their descriptions are
limited accordingly. Sources were accessed on 2026-09-15.

| Type | Source | Contribution and limit |
|---|---|---|
| Article | [NN/G — UX-Context Design](https://www.nngroup.com/articles/ux-context-design/) — July 24, 2026 | Curating product and user context for generation; supports the brief and persistent guidance. Does not establish that a file alone guarantees good design. |
| Article | [NN/G — The Custodial Era of UX](https://www.nngroup.com/articles/ai-ux-debt/) — August 28, 2026 | Explains UX debt from rapid generation and the role of evaluation. Supports reviewing usefulness and behavior before completion. |
| Article / demonstrations | [Anthropic — Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills) — November 12, 2025 | Examples of targeted visual prompting. Useful for art direction; aesthetic prescriptions require judgment. |
| Video | [NN/G — Homepage Design: 4 Common Mistakes](https://www.nngroup.com/videos/homepage-design-mistakes/) — July 10, 2024; 5 minutes | Publisher summary covers false floors, scrolling cues, familiar standards, and hierarchy. Useful when reviewing landing pages. |
| Video | [NN/G — "It Depends": Why UX Is Dependent on Context](https://www.nngroup.com/videos/it-depends-ux-context/) — July 12, 2019; 4 minutes | A short introduction to contextual UX judgment. Recommended background for applying rules without treating every default as universal. |
| Format reference | [Google Labs — DESIGN.md](https://github.com/google-labs-code/design.md) | Describes visual identity for coding agents. Complements a product-specific behavior brief. |
| Templates | [USWDS — Templates](https://designsystem.digital.gov/templates/) | Concrete page scaffolds, presented by the publisher as adaptable starting points. |
| Patterns | [GOV.UK — Patterns](https://design-system.service.gov.uk/patterns/) | Task-based design guidance with coded examples where available. |
| Component blocks | [shadcn/ui — Blocks](https://ui.shadcn.com/blocks) | Reusable React UI compositions; a starting implementation, not a finished product identity. |
| Standard reference | [W3C — WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/) | Authoritative accessibility criteria; evaluate all applicable requirements. |
| Technical guidance | [Google — Web Vitals](https://web.dev/articles/vitals) | Loading, responsiveness, and stability metrics with field-assessment guidance. |

## Maintenance

Keep this guide short enough for the team to use. After a recurring design
defect, add a concrete example or refine the relevant rule. Remove stale
exceptions. Keep the project brief and actual component tokens in agreement; do
not accumulate contradictory instructions after each generation attempt.

---

# Part B — How this site applies the guide

Everything below is project-specific. It is the record R12, R08 and the
"Maintenance" note ask for. `css/styles.css` is the implementation; if the two
disagree, one of them is wrong and must be fixed.

**The current look dates from 2026-12-27.** Bailey asked to "gamify the site a bit" and to theme it
on space exploration: one continuous story, the parts of the site as planets and stars, a hyperspace
jump for whoever wants to go straight to a part, and timelines drawn as stars. It stands on the look
of 2026-12-25 (clean and minimal, one typeface, repeated blocks behind radio buttons), which still
rules every ground. Five rules carry it, and a change that breaks one needs a reason in B4:

1. **Night between the places, a plain ground at each.** Reading happens on the ground, or on a flat
   night with the dark theme's own colours. No gradients, glass, textures, glow, nebulas or twinkling.
2. **Everything in the sky is drawn, and true.** Flat colour, one outline, one shaded side. A planet
   shows something its project is; the stars are measured positions. No sparkles.
3. **Space and type do the grouping.** Not boxes, tags, icons or numbers.
4. **One thing at a time.** Where the page would repeat the same block, the visitor picks
   one with a radio button.
5. **The visitor flies.** The rocket goes as far as they scroll or to the stop they pick; the jump
   happens because they pressed a link. Nothing holds the scrolling, and no word waits for a drawing.

In the 3D scene (B4) rules 1 and 2 give way in one point: light falls on round worlds, so there is
shading, and air and stars have an edge of light. There is still no nebula, no lens flare, no
twinkling and no made-up star.

| Part of the site | Place | Why it comes here |
|---|---|---|
| Opening | Home orbit: his photograph is the world the trip starts from | Who this is, before anything flies |
| Projects | Seven planets | The work is what a visitor came for, so it is the first landing |
| Experience | A constellation, a star for each stop | From where the work was done to how he got there |
| Skills | A station with four modules | What was picked up on the way, kept in one place |
| Off the clock | The moon | A landing with nothing to do |
| Contact | The ground station, back on Earth | The trip ends where a message can be sent |

## B1. Token roles (R12)

The role tokens at the top of `css/styles.css` are the only colours a component may use.
Their values are written there and nowhere else, this file included; `tools/contrast.py`
reads the stylesheet and checks every pair. There is one list of roles in **four
renderings**: light and dark, each in standard and high contrast. The Display control writes
the choice onto `<html>` (`data-theme`, `data-contrast`, `data-motion`, `data-text`); with
none set, the visitor's own `prefers-*` settings decide. Both themes live in one declaration
per token through `light-dark()`, switched by `color-scheme`, so one part of a page can be
turned dark by setting `color-scheme: dark` on it (the Experience section, terminal output).

| Role | Used for |
|---|---|
| `--surface-page` | The page: white, or a blue-black in the dark theme |
| `--surface-band` | A full-width band that sets one section apart |
| `--surface-raised`, `--surface-sunken` | A lab window, a form field, a box in a drawing; a quiet button under the pointer, a block of code |
| `--surface-invert`, `--text-on-invert(-muted)` | Index cards, which stay light in both themes |
| `--text`, `--text-muted` | Ink for all that is read or chosen: sentences, titles, options. A softer ink for short labels beside it (dates, counts), 7:1 or better on every surface. There is no pale grey text: size and weight do the ranking |
| `--border`, `--border-strong` | Rules between things |
| `--border-interactive` | The visible edge of a control: 3:1 or better on every surface (WCAG 1.4.11) |
| `--action`, `--text-on-action` | The one filled button. Ink, not a colour |
| `--accent` | Links, and "you are here": the line under the menu, the open stop |
| `--focus` | The focus ring on everything that takes focus |
| `--status-ok`, `--status-wait`, `--status-error` | Lab and form status, always with words |
| `--edge` | An outline for a quiet fill, transparent except in high contrast, where the fill is gone |
| `--night` | What is between the places, in both themes. The dark theme's page colour |
| `--ground`, `--limb` | The ground of a place on home, and the line of its horizon |
| `--line-art`, `--line-blend` | Turn a black-on-white drawing (the QPU circuit) over in the dark theme |
| `--sky`, `--hull(-shade)`, `--flame(-core)` | The rocket and its sky |

Colours that are not roles, all on purpose: the red rule and blue lines of an index card
(real card stock), the ground of the portrait's own photograph, black behind the demo
video, and the language colours in `src/languageColors.ts`, which are data. That table holds
3:1 against the page in both themes and keeps the languages of one chart apart for readers
with colour blindness (`tests/language-colours.test.mjs`).

Space is a 4 px scale (`--space-1` to `--space-9`) and `--section-spacing` between
sections. Radii are `--radius-sm/md/lg/full`. There is one shadow, under an index card.
Everything is sized in rem, so `:root[data-text="large"]` scales the whole page with one
declaration.

Movement has its own tokens. `--motion-fast` is for colour and fades and always applies.
`--motion-base`, `-slow`, `-long`, `-step` and `--travel` move something, and are zero under
reduced motion, so a rule written with them needs no second rule for it.

## B2. Typography (R13)

**Archivo**, for everything, in three widths served from `/fonts/`. The normal width is one
variable file, weights 400 to 700, for reading at 17 px and for headings inside a page. A wide
cut (118%, 14 KB, `--wide`) is for the page's title and home's section names. A narrow cut
(82%, 14 KB, `--narrow`) is for dates and labels. So the type has a voice without a second
typeface. The normal and wide files are preloaded. The fallback is Arial with its metrics fitted
to each weight and width, so the swap moves nothing. No page asks a third party for a font.
The two cuts were made from the Archivo project's own variable font (`2111276`), with the
same letters as the main file.

**Monospace** is the visitor's own system face and appears only where the text came out of a
terminal or is code. Not for labels, dates or buttons.

Sizes are the nine `--type-*` steps and nothing else; `tests/styles.test.mjs` fails on any
other. The letters inside a drawing are the exception: they are counted in the drawing's own
units, and get larger there when the drawing is narrow. Labels are sentence case; nothing is
set in tracked capitals. Reading text stops at `--measure-prose` (60ch, about 80 letters),
whatever size it is set in.

The four largest steps carry an outer limit in `vw`. It acts only when a visitor's own text
size is so large that one word would run off a phone. A phone window that is narrower than
17 rem in the visitor's own text size also lets go of the pinned header, which would otherwise
cover the page.

**Icons** appear on controls whose shape is the familiar label (menu, Display, close, the
arrows of a deck or a timeline, the lab's window buttons) and beside a status or an error.
They also mark a link that leaves for another site in a timeline, a release list or a lab
window, and the kind of a timeline entry. Not beside headings, or links in text. They are Font
Awesome Free paths inlined from `tools/icons.json`, always `aria-hidden`, and never a
control's only name.

## B3. What gets which shape (R07)

- **Nothing.** The default. A heading, a line of text and space around them.
- **A filled band** (`.band`, `--surface-band`), edge to edge, to set a section apart.
- **Radio buttons and panels** (`.picker`, `src/picker.ts`) where blocks of one kind repeat:
  the seven projects, the career, the skills, the two decks, the contact forms, and lists of
  parallel paragraphs on the project pages. See B4.
- **A ruled row** (`.ledger-row`) for each project on the projects index, where all of them
  must be compared at once.
- **An index card** (`.note-card`) for a dish or a game: one thing from a pile you go through.
- **A window** (`.guest-window`, `.transcript`) around something that is running, or did, and
  around the commands that ran it.
- **A sheet** (`.sheet`) for a menu over the page.
- **A disclosure** (`<details class="disclosure">`) for depth most visitors skip: the
  technical write-ups.
- **Tags** (`.chip`) are plain words in a list, not pills. One with `data-topic` is what the
  topic filter reads; its text must equal the label in `src/topics.ts`. One without it (a
  version, a commit count) is a fact about the item.
- **`.stat-list`** is a captioned `<dl>` for figures, with the source in words beside it.
  Figures are never animated.

Every project page begins with a breadcrumb, a name, a sentence or two and its own picture, and
ends with the write-up behind a disclosure, the timeline and the way on. What comes between is the
project's own. Right under the name stands the thing that says most about it (`.project-lead`):

| Project | Opens with |
|---|---|
| Flinstone | What the shell prints when it starts |
| KeyQuorum | A secret split and rebuilt at the command line |
| QPU | The workbench itself |
| Homework Central | Its screens |
| DevOps team | A sprint |
| MiTM lab | The demo, beside the legal note |
| EMR | Why the hospital asked, beside the two figures that matter |

Each project is a planet, the same drawing everywhere (`images/worlds/`):

| Project | Its planet |
|---|---|
| KeyQuorum | Three moons on a ring, two of them in: two of three |
| Flinstone | A rough stone |
| QPU | A qubit's state, on the sphere it is drawn on |
| Homework Central | Ruled paper |
| DevOps team | Twelve roles going round one goal |
| MiTM lab | Something standing in between |
| EMR | 26 lights, one for each hospital location |

One order for all seven made them read like one template. A figure is on a page only where it says
something about the work: no row of four for its own sake, and no commit counts. The shared `<head>`,
header and footer come from `tools/page-shell.mjs`.

## B4. Recorded decisions and exceptions

| Decision | Reason | What must stay true |
|---|---|---|
| **One story down the home page** (`.space`, `.ground`, `src/ship.ts`) | Asked for ("we tell a contiguous story, no need to jump around menus"). The rocket covers the way from one place to the next as far as the visitor has scrolled, leaves nose first, turns round and lands tail first. This is the one movement tied to scrolling, and it replaces the rule in `src/AGENTS.md` that there is none: it is the visitor's own hand that flies it, and it lies between the places, where there is nothing to read. | The scrolling is the browser's own: no holding, no snapping, no pinned section. The browser runs the animation (a view timeline), no script runs while scrolling, and nothing with words or with a height moves. Reduced motion, no script or no scroll timelines: the rocket has landed. All text is in the HTML in the same order as before. |
| **One 3D scene to fly through** (`src/fly.ts`, `src/scene/`) | Asked for ("free range exploration", "one large scene for everything", "light physics"). It changes four rules. R27: the scene moves as long as somebody flies. R29: it brings a rendering library, three.js, because lit round worlds one can fly round are the thing that was asked for; it is the site's one 3D library and loads after the page. Rules 1 and 2 of B1: real light instead of flat colour. B4's jump under a second: across a scene it takes 1.5 to 3 seconds, and any press ends it. | The plain page is the source: every word in the scene is copied from it, and "Read as a page" is always on the screen. The scene opens by itself only for somebody who has not begun to read, has not asked for less motion or data, and did not come for a part of the page. One hand flies it: hold and steer, or tap a name, or arrow keys and Space, or only "Next stop". Nobody can crash or get stuck. Words are HTML, never drawn. Under reduced motion a jump is a cut. Four seconds after arriving everything stands still and nothing is drawn any more. A slow device gets fewer pixels, then a hint to the page. |
| **The jump** (`src/warp.ts`, `src/jump.ts`, `src/page-motion.ts`) | Asked for ("a hyperspace animation appears and it will take the person to the planet"). A link in the header or on the star map, and any link between home, the projects and a project's page, goes through hyperspace: the page goes dark, lines run out of the middle, and the place's own drawing grows to where it stands. A planet you picked flies along. It is the browser's view transition, so the new page is loaded and ready before it starts, and it only moves pictures. | Under a second. Any key, click, swipe or turn of the wheel ends it. Back and forward keep the short step, because somebody who goes back wants to be there. Reduced motion, or a browser without view transitions, goes straight there. The dark comes and goes once, so nothing flashes. |
| **The star map** (`src/star-map.ts`) | It is the menu: every place in the order of the story, each project included. On a phone it opens from "Menu", on a wide screen from "Star map" beside the four plain links, which stay (R09). | Real links in lists, named by the page's own section names; what a place is out there stands beside it in small. A bottom sheet on a phone, so a thumb reaches it. |
| **The stars are the real ones** (`src/stars.ts`, `src/star-catalogue.ts`) | A made-up starfield is what every generated space page has. These are the 286 stars brighter than magnitude 3.65, where they stand over Sellersburg, Indiana, when the page is opened, each night part looking its own way. | Drawn once, never moving. None lies under words (`data-clear`). `tests/stars.test.mjs` checks the sums against a published example. Without script the night is plain. |
| **The skills are a station's modules** | The four radio buttons are the drawing: nothing is drawn twice, and the thing you see is the thing you press. | They keep their names, their order and 64 px of height. |
| **The career is a constellation the rocket flies along** (`[data-flight]`, `src/rocket.ts`) | Asked for ("replace it with a rocket instead and not use my face", then "use timelines as stars imagery"). A career is a list with an order and a "now": education is the launch pad and today's job is the top. Each stop is a real radio button and a star; the rocket flies along the lines to the stop you pick, engine burning while it moves, nose up both ways. It is night in both themes. The first flight of a visit waits until the rocket is on the screen, so nobody misses it. | The stylesheet opens the panel (`:has(:checked)`), so the choice works before the script loads. The script only flies the rocket. Arrow keys, a click and a drag all reach every stop, and the drag is never the only way (WCAG 2.5.7). A finger has to rest on the rocket for a moment to pick it up; a swipe that starts there scrolls the page. Reduced motion puts the rocket there at once, engine off. Without scripting, and in print, it is a list, newest first. |
| **Things that move stand for the projects** (`[data-object]`, `src/objects/`) | Asked for ("use some of the 3D objects and animations we had earlier"). KeyQuorum is nine people's USB keys, three departments and a master lock; a key dragged into the wrong department gets a red light and opens nothing. Flinstone is an open hard drive, Homework Central a notebook. Further down the two project pages a file's history forks and merges, the inside of a running computer shows drivers, kernel and waiting work, computers send each other files, and papers are cut into blocks on a disk. Shell commands belong in the live lab: only the messages still show the line that sends them. They are never a slide show: they move by themselves and answer to the hand, with no steps to go through. What they show is what the project's own code does; only the people and the files are made up. | Each runs only on the screen, has a Pause button and works by keyboard. With reduced motion nothing moves by itself and an action goes straight to its result. The red light is never alone: the lock stays shut and a sentence says why. Without scripting the capture is there instead. They are drawn flat (`src/objects/flat.ts`): plain colour, one outline, one plain side where a thing is thick, and blue for what moves or can be moved. No gradients, shine, grain or shadows. The hard drive is the one exception, because a polished platter is what the thing is; it has its own materials in `disk.ts`. The colours are the same in the dark, because steel is steel. |
| Its layout follows **the width of its own box**, not of the window (`@container career`) | Larger text and a narrow window are the same problem, and only the box knows about both. From 66 rem the stops and the open panel stand side by side; under that a stop opens in place, under its button; under 19 rem the year goes above the name; under 13 rem the sky goes and the list stays. | The rocket must be level with its stop in every one of them. `tools/audit-a11y.mjs` measures it. |
| **Radio buttons for repeated blocks** | Asked for ("any duplicate divs that can be hidden behind radio buttons, hide"). Google's guidance suggests five options or fewer. The projects and the career have seven, all visible, because leaving two out would hide work. | Native radios in a `<fieldset>` with a `<legend>`, one already chosen (the career's stops are a named `role="radiogroup"`, because they share one grid with the panels). Every panel stays in the HTML. Without scripting, in print, and in a browser without `:has()`, every panel shows. No panel holds the only copy of something a visitor must see. No circle is drawn: 22 of them made home read like a form. The input is stretched over its label, so the focus ring goes round the whole choice, and the chosen one has a blue bar and heavier words, never colour alone. |
| **A closed panel is closed to the eye, not to a search** (`src/picker.ts`) | What is behind a button is still on the page, and people look for a word with Ctrl+F. A closed panel is `hidden="until-found"`: the browser's own search, a link and an address all open the panel they lead into. | A panel must have been drawn before it is closed that way, because the browser keeps the height it last had. That is what the two frames in `putAway()` are for. `[hidden]` still removes everything else. |
| **The row you press stays where it is** (`settleRows()`) | On a phone a panel opens between the rows. Without this the row leaves the finger when a longer panel above it closes. | The script does the holding, so `overflow-anchor: none` is set on `<html>` once, when the page starts: Safari ignores it if it comes together with the choice, and then both correct for the same thing. |
| **Back and reload find what was open** (`src/keep-open.ts`) | Someone who opened the QPU, read its page and pressed Back expects the QPU, not the first project. | The choice is kept in the page's own history entry, not on the device. The radio buttons say `autocomplete="off"`, because a browser puts them back too late: after the first paint. Any other `history.replaceState()` must hand on `history.state`. |
| **Republic Bank is a panel, not an `<article id="role-…">`** | It is his current job and the page says so. Entries with a role id are matched by the Experience e-mails and the sign-up form, and the newsletter Worker refuses an id it does not know. | To make it an e-mailed role: add the label in `newsletter-worker/topics.mjs`, deploy that Worker, then change the markup. In that order, or sign-ups fail. |
| **Pages travel** (`@view-transition`, `src/page-motion.ts`) | Asked for. The header holds still, the line under the menu glides to where you are, and a project takes its name and its picture along from the list to its page and back. The new page rises when you go on and drops when you go back. | It is off under reduced motion, the Display control's choice included. In a browser without it a link is a link. A picture that travels must be the same file, or the same drawing, on both pages. Nothing waits for it: the old page fades within 90 ms, and a click during the trip ends it and goes where it was aimed. A page opened on one of its parts, or with Back, draws its first frame when it is long enough to be there (`<link rel="expect">`). From under an open menu the page leaves as one picture, because a named part would be drawn above the menu. |
| **Labs start when they are reached** (`src/near.ts`) | Three labs are whole programs from other sites. They load when the visitor is within half a window of them, and say so until then. The forms' robot check (Cloudflare Turnstile) loads the same way, one window ahead of the contact section. | A lab must not take the keyboard focus or scroll the page while it starts, and its place is kept from the start. The form must be usable by the time it is on the screen. |
| The site has a **Display control** (`src/display.ts`): theme, contrast, motion, text size | Asked for ("still ADA compliant — perhaps a setting?"). The page already meets AA; this lets a visitor go past it. Each choice is a `data-*` attribute on `<html>`; "System" means the attribute is absent and the media query decides, so the first paint and the settled page agree. It is kept in `localStorage` (`bf-display`). Native radios in fieldsets. | The panel opens from the button on Enter, focus lands on the current theme, an arrow key changes it, the choice survives a reload, Escape closes it and focus returns. `tools/audit-a11y.mjs` checks this. The boot script in `tools/page-shell.mjs` and `applyPrefs()` must do the same thing, or the page flashes on load. |
| **Menus open as sheets** (`src/sheet.ts`) | Asked for: a bottom sheet on a phone, a side sheet on a desktop. Each is one native modal `<dialog>`, so the browser supplies the focus trap, the inert page and Escape. | Escape, the close button and the scrim all close it and return focus. Dragging the handle is a shortcut only. |
| **Filter by topic** on home (`src/topics.ts`); the projects index follows it | Asked for. Toggle buttons with `aria-pressed`, grouped, each with its count. Any match counts, so adding a topic never hides more. It is a closed disclosure, because 22 buttons fill a screen and most visitors do not need them. A project the filter hides takes its radio button with it. The choice travels as `?topics=` on every same-origin page link (`src/topics-carry.ts`); the index shows a status line and a way back. Nothing is stored on the device. | `tests/topics.test.mjs`. With scripting off nothing is hidden and neither the control nor the status line shows. |
| **Topic assignments** | Each tag is evidenced. Languages come from the repositories' Linguist splits (`data/project-metadata.json`): Flinstone C and Assembly; KeyQuorum Rust and TypeScript (its lab); Homework Central C#, TypeScript and Rust (its `rust/` kernels); QPU TypeScript; the EMR's Kotlin and Java are the curated estimate. Platforms and practice come from each repository's code and docs: Flinstone's Cloudflare Worker and Durable Object, Emscripten shell (WebAssembly), TCP/IP and Wi-Fi stack (networking) and kernel (systems programming); KeyQuorum's SQLite store, Cloudflare Workers, R2 and Access, WebAssembly lab, security model, and relay operations with Terraform, backups and secrets (system administration); Homework Central's React frontend, PostgreSQL, Docker Compose and Kubernetes layout (Docker, system administration) and neural moderation model (machine learning); QPU's React workbench, compiler and quantum simulator; the EMR's Firebase and HIPAA-focused testing (security); the MiTM lab's ARP spoofing and reverse-shell attack-and-defense work (security, networking) and its router port-forwarding setup (system administration); the DevOps team's TypeScript mod (13% of its repository), its Security Engineer role with code, dependency and secret scans (security), and its CI Engineer role, push gate and own GitHub Actions checks (CI/CD). Roles carry the stack the résumé names: Baker Hill C#, TypeScript and CI/CD; the EMR team Kotlin, Java, Firebase and security. Tutoring carries security because the role on the page included cybersecurity; the résumé does not list it. HTML is not a topic: it is a fraction of a percent of every repository. | A new tag needs the same kind of evidence. Do not tag an item with a topic its repository or the résumé does not show. |
| Three projects show a **text transcript** (Flinstone, KeyQuorum, DevOps), not a screenshot | R15 asks for evidence of the product running, and for a terminal that evidence is text. As text it can be selected, searched, zoomed and reflowed. | A transcript is the output of a local run. Never tidy one: where something is left out, the note beside it says so. The boxes on the MiTM page look alike but hold the report's commands, not output, and say that. |
| **The timeline shows five commits at a time** (`src/timeline.ts`) | A long history stays scannable as dates and titles while one is readable. Picking is explicit (click, arrow keys, pager) and never follows the scroll: an earlier version did, and the page jittered. It is a constellation (asked for): a large star for a release, a small one for a change, joined in order, the open one blue with a ring. There is no rocket: one beside every commit list made the career's own look like part of a template. From 72 rem the list stays on the screen beside the write-up, under the header, and its heading scrolls away. | At most one row shows its summary and at most one its card. "Show details" is offered only where there is more to read than the summary, and a link says what it opens: a commit, a pull request, or GitHub. "n of m" and the range say that there is more. `aria-current` says what the blue mark says. |
| Commit bodies are rendered with react-markdown and KaTeX, behind a dynamic import | They are pull request text: lists, tables, maths. The cost is real (about 190 KB compressed), so nothing of it loads until a visitor opens a card. | Never pull `commitBody` into the main bundle. Never enable `rehype-raw`: this is other people's writing and must stay text. `tests/commitbody.test.mjs`. |
| **The index cards are dealt in steps, about 24 a second** (`src/deck.ts`) | Asked for, and the one place on the site where motion is not smooth on purpose: it reads as cards being dealt one at a time. A drag follows the finger at full speed. | `FRAMES_PER_SECOND` is the one place to change it. Derive the step from elapsed time, not from counting frames. |
| The card stack's geometry is in `src/deck.ts`, not the stylesheet | Every card is posed from one progress value, so a drag and a button press run the same code. | The stylesheet owns how a card looks. Without scripting the cards are a plain list. |
| The arrows of a deck have no visible text, and tapping a card behind the front one is pointer-only | Previous and next either side of a visible "n of m" are familiar controls. The tap is a shortcut; the arrows and the arrow keys reach every card. | Each arrow names its deck ("Next game") and is 48 px. The count stays: a pile that goes round has no other end. |
| Links inside a sentence are under 24 px high | WCAG 2.5.8's inline exception. | Every link that stands alone has a real target box. |
| **A link to the site shows a name and a picture** (`tools/page-shell.mjs`) | A message or a post draws a card from these tags; without them the card is a bare address. Every page also names its one address (`rel="canonical"`), so a topic filter or `/index.html` is not a second page. | The picture is `images/share.jpg`, taken from the home page's opening by `tools/share-picture.mjs`. Take it again when the opening changes. The 404 page has neither. |
| **Paper** gets the content and nothing else | Every closed panel and fold-out is printed. Menus, controls, forms, the sky and the lab windows are not. | `tests/styles.test.mjs` checks that closed panels print. |
| **An animated sprint on the DevOps team page** (`src/sprint.ts`) | Asked for: motion that shows how a DevOps and Agile system works. One ordered list of steps drives the loop, the board and the ten days. It includes a goal failing a test and going back. It plays once when reached and stops off screen. The goals are invented and the caption says so; the rules are the project's, at the commit it names. | With scripting off the loop, the finished board and every step are readable. Reduced motion plays nothing by itself. Any control stops the autoplay for good. Stepping never changes the page's height. `tests/sprint.test.mjs` checks every move against the board's rules. |
| That board **switches to a visitor's project** (`src/whatif.ts`) | Asked for: one board instead of two. Everything happens in the browser, so the site's servers never fetch an address a visitor types. Loading reads file names only. | The caption says that the sprint is scripted, that no agent ran and that the project is unchanged. Files that may hold secrets are left out. A failed reading keeps the board as it was. |
| The language split is a **donut** | Asked for, over a stacked bar. It stays a quick read because `foldLanguages()` turns a list of more than seven languages into the five largest and "Other". | One table of colours (`src/languageColors.ts`). The chart has its own label and the legend is `aria-hidden`, so nothing is read twice. |
| The technical prose sits behind **"Read the technical write-up"** | Visitors called the pages word soup. A short plain paragraph is what everyone sees; the unedited prose is one click away in a native `<details>`. | It is a native `<details>`: no script is needed to open it, and it is open in print. |
| **Flinstone's released / in-development switch** (`src/buildSwitch.ts`) | Asked for: one switch at the top of the page. Two radio buttons swap every `[data-build-panel]` and the lab's build. The choice is in the address (`?build=develop`) and in the history. The in-development timeline adds one node listing the `PRE` builds, curated in `src/development.ts`. | Without scripting the switch stays hidden and the released panels show. `mountBuildSwitches` runs before `mountGuestWindows`. The status text, the development layer and the article are updated by hand when `develop` gains a build; when it is promoted they are removed. |
| The Flinstone lab may never attach | Third-party cross-origin isolation, outside this repository's control. The page says so (R21). | |
| **Contact: the message form first, the details after it** | On a phone the details stand below the form, so a tap on "Contact" lands on the form. The sign-up form is the other panel. | The details stay in the HTML, with a phone number and a mail link that work without script. |
| Two small extras beside the contact details (`src/contact-details.ts`): his local time, and "Copy" beside the address | The hour in Indiana answers "can I call now?". Both are added by script; the time zone and the mail link are in the HTML and work without them. | The clock is `aria-live="off"`. The result of a copy is said in words. |

## B5. Verified / not verified

**2026-12-27, for the flat drawings, the choices without circles, the wide titles and the pages'
own openings:**

- **Tests.** `npm test` passes: 404 tests. `tools/contrast.py`: no failures.
- **By eye**, on the branch's preview: home and the seven project pages in light at 1,280 px and in
  dark at 500 px; the project index in dark at 500 px. A choice was changed with an arrow key, and
  its focus ring shows.
- **Not re-run:** the rendered audit, axe, Lighthouse, WebKit, Firefox and widths under 500 px. The
  build environment had no browser of its own. What follows on those is from 25 December, before
  this change. Run `node tools/audit-a11y.mjs` before this goes to `main`.

**2026-12-25, for the look before that**, against the rendered pages in Chromium unless it says
otherwise:

- **Tests.** `npm test` passes: 347 tests. Each of the three new rules in `tests/styles.test.mjs`
  (text sizes, closed panels on paper, advice for a mouse and for a finger) was broken on
  purpose once to see it fail.
- **Contrast.** `tools/contrast.py`: no failures in any of the four renderings, the rocket
  and the e-mail palette included.
- **The rendered audit** ends `AUDIT CLEAN`: ten pages, four renderings, three widths, every
  fold-out and radio button opened. Its new part was checked against a copy broken in five
  ways, and it reported all five.
- **axe-core 4.14.1**, WCAG 2.2 AA and best practice, on every page as it opens and after each
  radio button and fold-out: 88 page states, no violations.
- **Lighthouse 13.9.1**, from a local server that compresses like GitHub Pages: 100 in every
  category on the nine pages with content on a phone, and on the four tried on a desktop. The largest
  part of the page is drawn after 0.9 to 1.8 s on its slow phone and 0.3 to 0.4 s on its
  desktop. Nothing shifts. The site before this change had 91 on home and 75 on KeyQuorum,
  where the same took 15.3 s.
- **Three engines.** The rocket, the held rows, a link to a part of another page and a page
  change were driven in Chromium, WebKit 26.6 and Firefox 162.
- **Page changes.** A link pressed at seven moments during one still goes where it was aimed;
  a page opened on a part is there from its first frame, also with the processor slowed four
  times; Back and reload find what was open and the same place, with and without the
  browser's page cache.
- **Odd windows.** 320, 360 and 390 px, 390 px with text at 150% and 200%, 3,440 px, forced
  colours in both themes: nothing runs off the side and nothing is covered.
- **Without scripting** every panel, stop and write-up on home and the project pages is
  there to read. **On paper** too: home is 12 sheets, and the four project
  pages printed take 6 to 15.
- **The newsletter's reader** finds the same roles in the Experience section before and after,
  so the redesign sends no e-mail.

**Still true from earlier work, and not re-run in this pass:**

- **Project evidence.** Each project was built and run locally before anything was
  published, and every caption carries the commit and the date. The pictures that open four
  project pages are newer: three were captured on 25 December 2026 from the public labs
  (KeyQuorum's key tree; Flinstone's shell after `whoami`, `version`, `dir`, `cat readme.txt`
  and `ping 10.0.2.2`; the QPU's GHZ example), and the fourth is a crop of Homework Central's
  chat capture. QPU's pictures are the
  workbench's own canvas. Flinstone's transcript is a host `make all` build. KeyQuorum's is a
  2-of-3 split, its tree, and a reconstruct from two shares. Homework Central's three
  captures are its own React frontend, ASP.NET Core API and PostgreSQL, started from the
  repository: general chat, a mention arriving in the recipient's inbox, and the moderation
  model's architecture and mesh from the unmerged branch `cursor/training-speed-c7b9`.
- **To repeat the Homework Central run:** Microsoft's CDN is blocked in the cloud
  environment, but Ubuntu's archive carries `dotnet-sdk-10.0`; relax the feature band in a
  scratch copy's `global.json`. A mention cannot reach a persona whose name has a space, and
  a persona can only notify its own tenant, so the capture renames one locally and sends from
  DevAdmin. The model was initialized but not trained, because the training examples need a
  local Ollama model this environment cannot fetch; the caption claims no training.
- **"What if"**, on the branch's previews: public repositories read from GitHub, GitLab.com
  and Bitbucket, and a host it cannot read; a made-up folder through the page's own drop
  handler.

**Not verified, and not claimed anywhere on the site:**

- **A screen reader.** There is none in the build environment. Roles, names and heading order
  were checked structurally, which is not the same as hearing them (R26).
- **Field Core Web Vitals.** The site has no analytics, so there is no real-visitor figure.
  Lighthouse is a laboratory reading from one machine.
- **Whether a hiring engineer can do what they came for.** Nobody was observed.
- **A folder dragged from a visitor's own computer** into the DevOps page's board.
- **The EMR has no screenshot, and cannot have one.** Its tree is not public. Inventing a
  mock-up would be the fabricated evidence R15 forbids.
- One line in the food deck (Spaghetti) describes the dish rather than Bailey's relationship
  to it, because no personal detail was supplied. It is marked here, not invented around.

## Contact form addition (2026-09-16)
The user authorized a Turnstile-protected contact form, a separate workers.dev
API, and Resend email delivery. Namecheap DNS and GitHub Pages remain in place.
The form extends the existing single-column contact section and semantic tokens.
It preserves the direct email link and announces pending, failure and success
states. The frontend remains unpublished until Resend domain verification and
its encrypted API key are ready. Automated backend tests and TypeScript compile
pass; production email delivery and interactive browser verification remain
pending those prerequisites.

## Newsletter sign-up addition (2026-12-02)
An "Email updates" form (first titled "Project updates") joins the contact section, below the contact pair. It reuses
the contact form's classes, tokens and status tones, so no new token or contrast case is
needed. The whole section has one Turnstile widget, in the contact form (action
`contact`, from `src/turnstile.ts`), which covers both forms; each submit spends its own
single-use token and the widget renews the next one by itself. The form ships with `hidden` and stays hidden, with or
without scripting, until `NEWSLETTER_API` in `src/newsletter-api.ts` names the deployed
newsletter Worker. Server messages are written as text, not markup. Interactive browser
verification is pending that deployment.

Since 2026-12-25 the two forms share one place: two radio buttons, "Send me a message" and
"Get email updates", choose which one shows. The pair appears only once the sign-up form does.
Both forms stay in the page, and Turnstile loads when the visitor is within one window height
of them.

The form has a required consent checkbox (`.consent`, a 24 px box with `accent-color`
from `--accent`). The contact form gains the same kind of box, "Also email me project
updates", hidden on the same condition; ticking it spends a second token from the same
widget and sends a confirmation email to the address typed above after the message is
sent. Both the sign-up note and the sign-up answer ask people to check their spam folder
if the confirmation does not arrive.

A subscription covers every project by default. The form has no project checkboxes of
its own: it follows the page's topic filter (B4, `src/topics.ts`, which announces each
change as a `topicfilterchange` event), and a line above the address says which
projects the current selection would email, using the same OR match the filter shows.
Only the five projects marked `data-newsletter-project` count, because only those projects
ship releases. The contact form's box always signs up for every project. The welcome
email's link opens the same form in preferences mode (`#newsletter-manage=<token>`,
read and then removed from the address bar): the address fields hide, "Save my choice"
saves the filter's selection, and a ghost button removes the address.

## Email design (2026-12-07)
The emails were not part of the 2026-12-25 redesign and keep the look described here. "The
site" in this section is the site as it was on 2026-12-07.

The newsletter Worker's four emails (`newsletter-worker/email/*.mjs`) follow the commit-log
direction in table markup with inline styles, a dark palette in one `prefers-color-scheme`
block, and no script. Values live in `email/tokens.mjs`; `tools/contrast.py` checks every
text pair in both renderings.

Deviations from the site's tokens, each made for contrast on a paper card or in clients
that dim colours:
- Ground is the site's "sunken" surface; muted text is `--text-subtle`.
- Dark action `#e0b27a` (site `#c98a4a`) and dark label `#9dc389` (site `#7ea36a`), lighter
  so small text clears 4.5:1 on the dark card.
- Button text: light `#fffaf0` (site `#ffffff`), dark `#10120f` (site `#0b0c0a`), so the
  button label matches the card it sits on.

Fonts are the site's three (Fraunces, Sora, IBM Plex Mono) through one Google Fonts
`<link>`, with Georgia, system sans and monospace stacks behind them, so clients that
ignore the link still read well. The BF mark is a 120 px PNG (email clients drop SVG), a
dark tile and a light tile, swapped in the dark block. It is drawn in Fraunces, not traced
from `favicon.svg`; the alt text uses the action colour so it stays legible with images
blocked. Both PNGs load from `bailey-forbes.com/images/email/`, so they resolve only after
the Pages deploy.

The experience-update broadcast (`email/experience.mjs`) is the same newsletter with the
eyebrow "Experience updates": a tag per change (New role, Updated, Figures), the first
story in the lead size and the next five compact, and one line each for any more. Copy is
third person and restates only what the page says (title, organization, dates, bullets,
figure values); a note from Bailey, when there is one, sits above the stories. It adds no
colours or fonts to `email/tokens.mjs`.

## Experience updates addition (2026-12-07)
The sign-up form (now titled "Email updates") offers two separate opt-ins in a native
`<fieldset data-newsletter-kinds>` with the legend "Send me:" (R22, R25). "Project
releases" is ticked by default, so an existing sign-up behaves as before; "Experience
updates" is never pre-ticked (`autocomplete="off"`). Both are native checkboxes in the
`.consent` label pattern: a 1.5 rem box beside its text, stacking at 320 px, with the
shared focus ring. A small reset (`.contact-form fieldset.kinds`) removes the browser
border and uses existing tokens only, so no new contrast case is needed.

At least one box must be ticked. When neither is, submit is blocked, the form keeps its
values, the error goes into the `role=status` line, the fieldset is linked to it with
`aria-describedby`, and focus moves to the first box. The "no project matches" error
applies only when project releases are ticked; with it off the topic line says the
topics do not matter. The fieldset is not part of `data-newsletter-signup`, so it stays
visible in preferences mode, where it is filled from the stored choice and "Save my
choice" can switch between projects only, experience only, and both. The request sends
`kinds` (`"projects"`, `"experience"`); a reply without `experience` means off, and a
server message such as "not available yet" is shown as text. The contact form's "Also
email me project updates" box stays projects-only.

## Carried filter and newsletter topics addition (2026-12-11)
The form now has topic choices of its own, replacing "it follows the page's topic filter"
above. Under "Send me:" a native `<details>` ("Newsletter topics") holds one `<fieldset>`
per topic group (legends Languages, Platforms, Practices) of native checkboxes in the
`.consent` pattern, listing only the topics present on the page (`presentTopics()`). Rows
and the summary are 44 px tall, with the shared focus ring and existing tokens only, so
no new contrast case. The picker is built by script; without it the form stays hidden
anyway.

The boxes copy the filter until the reader changes one (`src/newsletter-mirror.ts`); a
line under them says whether they still follow it, and "Match my filter" (a ghost button,
disabled while the boxes already match) copies it again. The form only listens to
`topicfilterchange`; it never dispatches it or writes `?topics=`. A chosen topic means
"anything tagged with any of them": the release projects give `projects`, the experience
entries (`article[id^="role-"]`) give `roles`, and no topic means every project and role.
The one `[data-newsletter-scope]` line says what the choice matches; when a ticked kind
matches nothing it says so and submit is refused for that kind (R20, R22). Requests send
`{ kinds, topics, projects, roles }`; preferences mode starts the boxes from the topics
the manage token carries, else from the filter.

The filter has one control, on home. Its selection travels in the address as
`?topics=` on every same-origin link (`src/topics-carry.ts`), so the projects index
follows it with a `role=status` banner and a "Change topics" link instead of a control of
its own (B4). The query reaches the site's host with each request; it holds topic ids
only, and nothing is written to the device. `carryLinks` runs before the menu sheet
copies the nav links, so the copies carry the query too. The home privacy note under the
sign-up says this, and that the chosen topics go with the subscription.

The confirm and welcome emails show a "Your choice" block (`newsletter-worker/email/choice.mjs`)
above the button: a small mono title and three rows in the existing `labelledRows`
pattern. Topics lists the topic labels, or None. Experience lists the role headings, All
when experience is on with no narrower choice, or None when it is off. Projects works the
same way for the release projects. Every word comes from the Worker's label maps
(`newsletter-worker/topics.mjs`, `PROJECTS`), never from the request. The block uses
existing email tokens, so no new contrast case. The preferences answer carries the same
rows as data. In templates the block is the optional `CHOICE_HTML` and `CHOICE_TEXT`,
empty when absent, so copies already published to Resend read as before until they are
republished.

## Projects by name in the newsletter picker (2026-12-25)
"Newsletter topics" now holds four sub-groups, each its own native `<details>`: Languages,
Platforms, Practices and Projects. They start closed, a group that already holds a tick
starts open, and every summary shows its count, so a collapsed choice is never hidden
(R20). Groups are indented one `--space-5` step under "Newsletter topics" and their boxes
one step more. Rows and summaries stay 44 px tall, with the shared chevron and focus ring.
Each group keeps a `<fieldset>` whose legend is visually hidden, because the summary
already shows the name.

"Projects" lists the projects marked `data-newsletter-project` by name. A project is emailed
when a chosen topic matches it or its own box is ticked; nothing chosen still means every
project. Project ticks never follow the filter and do not narrow experience updates. With
"Project releases" unticked they are disabled and the group's summary says why.
Preferences mode ticks the stored projects that the stored topics do not account for.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](AGENTS.md): the design rule set this site is built to
- [`docs/agents/multi-repo.md`](docs/agents/multi-repo.md): evidence rules R15 and R16 apply to project figures
- [`projects/AGENTS.md`](projects/AGENTS.md): design rules and evidence rules for project pages
- [`src/AGENTS.md`](src/AGENTS.md): design rules the components must follow
- [`newsletter-worker/AGENTS.md`](newsletter-worker/AGENTS.md): the email templates follow Part B's email notes
