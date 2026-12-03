/**
 * The browser-side merge layer, exercised through the compiled output.
 *
 * These run against what the build actually emits rather than a
 * re-implementation, so `npm test` builds first (see the `pretest` script).
 * Nothing here touches the DOM — src/projectMetadata.ts is deliberately free of
 * it, which is what makes the merge rules testable at all.
 *
 * Imported from modules/ rather than js/: js/ is now a bundle, one minified
 * file per entry point with no exports to reach into. tools/build.mjs emits
 * modules/ alongside it for exactly this — the same sources, transpiled
 * one-to-one so a single module can be imported on its own.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { PORTFOLIO } from "../modules/data.js";
import { developmentFor } from "../modules/development.js";
import { GENERATED_PROJECT_METADATA } from "../modules/generated/projectMetadata.js";
import { hasCuratedColor, languageColor } from "../modules/languageColors.js";
import {
  commitCountFor,
  languagesFor,
  mergedPullRequestsFor,
  namedReleasesFor,
  repositoryMetadata,
  timelineEvents,
  versionFor,
} from "../modules/projectMetadata.js";

test("curated language colours are preserved exactly", () => {
  assert.equal(languageColor("TypeScript"), "#3178c6");
  assert.equal(languageColor("CSS"), "#c98a4a");
  assert.equal(languageColor("JavaScript"), "#f1e05a");
  assert.equal(languageColor("HTML"), "#e34c26");
  assert.equal(languageColor("C"), "#555555");
  assert.equal(languageColor("Rust"), "#dea584");
  assert.equal(languageColor("Kotlin"), "#A97BFF");
  assert.equal(languageColor("Firebase / REST"), "#FFA000");
});

test("an unknown language gets a deterministic fallback rather than breaking", () => {
  const first = languageColor("Brainfuck");
  assert.match(first, /^#[0-9a-f]{6}$/i);
  assert.equal(languageColor("Brainfuck"), first, "must be stable across calls");
  assert.equal(hasCuratedColor("Brainfuck"), false);

  // The fallback palette is small and deliberately so, which means two unknown
  // languages can share a swatch. What matters is that the hash spreads across
  // the palette rather than parking every unknown on one colour.
  const spread = new Set(
    ["Jupyter Notebook", "Zephyr", "Nim", "Crystal", "Elixir", "Haskell", "OCaml", "Raku", "Ada", "Prolog"]
      .map(languageColor),
  );
  assert.ok(spread.size >= 4, `expected a spread of fallback colours, got ${spread.size}`);

  // Edge inputs still return a usable colour.
  assert.match(languageColor(""), /^#[0-9a-f]{6}$/i);
});

test("every language in the generated snapshot resolves to a colour", () => {
  for (const metadata of Object.values(GENERATED_PROJECT_METADATA.projects)) {
    for (const language of metadata.languages) {
      assert.match(
        languageColor(language.name),
        /^#[0-9a-f]{6}$/i,
        `${language.name} must resolve`,
      );
    }
  }
});

test("a project with a repository renders generated languages", () => {
  const languages = languagesFor("flinstone");
  assert.ok(languages && languages.length > 0);
  assert.ok(languages.every((language) => typeof language.color === "string"));
  assert.ok(
    Math.abs(languages.reduce((sum, language) => sum + language.pct, 0) - 100) < 0.05,
    "the rendered bar must still fill its track",
  );
});

test("a project without a repository keeps its curated split", () => {
  // The EMR client tree is private; its page says the split is an estimate.
  assert.equal(repositoryMetadata("emr"), undefined);
  assert.deepEqual(languagesFor("emr"), PORTFOLIO.languages.emr);
  assert.equal(versionFor("emr"), undefined);
  assert.equal(commitCountFor("emr"), undefined);
  assert.equal(mergedPullRequestsFor("emr"), undefined);
});

// The sync workflow runs this suite against freshly fetched data, so it must
// not pin any real repository's language count: KeyQuorum was Rust-only until
// its WebAssembly lab landed. The single-language 100% case itself is covered
// by languages.test.mjs; here we check the render path mirrors the snapshot.
test("each repository renders exactly its generated segments, a lone language at full width", () => {
  for (const [project, metadata] of Object.entries(GENERATED_PROJECT_METADATA.projects)) {
    if (metadata.languages.length === 0) continue;
    const languages = languagesFor(project);
    assert.deepEqual(
      languages.map(({ name, pct }) => ({ name, pct })),
      metadata.languages.map(({ name, pct }) => ({ name, pct })),
      `${project} must render its generated split unchanged`,
    );
    if (languages.length === 1) assert.equal(languages[0].pct, 100);
  }
});

test("repository facts are exposed for the page hooks", () => {
  assert.equal(typeof commitCountFor("flinstone"), "number");
  assert.ok(commitCountFor("flinstone") > 0);
  assert.equal(typeof mergedPullRequestsFor("homework-central"), "number");
  assert.equal(versionFor("flinstone"), GENERATED_PROJECT_METADATA.projects.flinstone.latestVersion);
});

test("every curated event survives the merge", () => {
  const merged = timelineEvents();
  for (const curated of PORTFOLIO.events) {
    assert.ok(
      merged.some(
        (event) =>
          event.date === curated.date &&
          event.title === curated.title &&
          event.project === curated.project &&
          event.detail === curated.detail,
      ),
      `curated event lost: ${curated.date} ${curated.title}`,
    );
  }
});

test("the merge introduces no duplicate entries", () => {
  const merged = timelineEvents();
  const keys = merged.map(
    (event) => `${event.project}|${event.date}|${event.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`,
  );
  assert.equal(new Set(keys).size, keys.length, "a milestone appears twice");
});

/**
 * The last day a curated date covers. Mirrors coverageEnd in
 * src/projectMetadata.ts: curated dates are mixed precision, and a
 * month-granular entry stands for its whole month.
 */
function coverageEnd(date) {
  return /^\d{4}-\d{2}$/.test(date) ? `${date}-31` : date;
}

test("a month-granular curated entry covers its whole month", () => {
  // The rule has to hold for the EMR-style "2021-08" dates too, or a generated
  // 2021-08-15 would compare greater than the curated cutoff and backfill a
  // month that is already written by hand.
  assert.ok("2021-08-15" > "2021-08", "raw comparison is the trap being avoided");
  assert.ok("2021-08-15" <= coverageEnd("2021-08"), "expanded cutoff covers the month");
  assert.ok("2021-08-31" <= coverageEnd("2021-08"));
  assert.ok("2021-09-01" > coverageEnd("2021-08"), "the next month is still open");
  // A day-granular cutoff is unchanged.
  assert.equal(coverageEnd("2026-09-15"), "2026-09-15");
});

test("generated events never backfill a period already written by hand", () => {
  const curatedNewest = new Map();
  for (const event of PORTFOLIO.events) {
    const covered = coverageEnd(event.date);
    const seen = curatedNewest.get(event.project);
    if (seen === undefined || covered > seen) {
      curatedNewest.set(event.project, covered);
    }
  }

  const curatedKeys = new Set(
    PORTFOLIO.events.map((event) => `${event.project}|${event.date}|${event.title}`),
  );

  for (const event of timelineEvents()) {
    if (curatedKeys.has(`${event.project}|${event.date}|${event.title}`)) {
      continue;
    }
    const cutoff = curatedNewest.get(event.project);
    assert.ok(
      cutoff === undefined || event.date > cutoff,
      `generated event ${event.date} "${event.title}" falls inside curated coverage (through ${cutoff})`,
    );
  }
});

test("every merged event is renderable by the timeline", () => {
  for (const event of timelineEvents()) {
    assert.match(event.date, /^\d{4}-\d{2}(-\d{2})?$/);
    assert.ok(event.kind === "feature" || event.kind === "release");
    assert.ok(typeof event.title === "string" && event.title.trim() !== "");
    assert.ok(typeof event.detail === "string" && event.detail.trim() !== "");
    assert.ok(Object.prototype.hasOwnProperty.call(PORTFOLIO.projects, event.project));
    if (event.href !== undefined) {
      assert.match(event.href, /^https:\/\/github\.com\//);
    }
  }
});

test("the generated snapshot only describes published portfolio projects", () => {
  for (const projectId of Object.keys(GENERATED_PROJECT_METADATA.projects)) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(PORTFOLIO.projects, projectId),
      `${projectId} is not a published project`,
    );
  }
});

test("named releases render newest first regardless of how data.ts lists them", () => {
  // PORTFOLIO.namedReleases.flinstone is migrated verbatim from the old
  // static page and grows by appending the newest release to the end — the
  // natural place to add one, and not sorted order. namedReleasesFor must
  // sort rather than trust either source's own ordering.
  const releases = namedReleasesFor("flinstone");
  assert.ok(releases.length > 1);
  const startDates = releases.map((release) => release.startDate);
  const sorted = [...startDates].sort().reverse();
  assert.deepEqual(startDates, sorted);
  assert.equal(releases[0].version, "5.2.1 / 5.2.2");
});

test("curated named releases newer than the generated list extend it without doubling", () => {
  const releases = namedReleasesFor("flinstone");
  const versions = releases.map((release) => release.version);
  // Generated rows stay; curated rows past the newest generated one are added.
  assert.ok(versions.includes("5.0.0"));
  assert.ok(versions.includes("5.1.0"));
  assert.ok(versions.includes("5.2.0"));
  assert.equal(new Set(versions).size, versions.length);
  // A curated row the generated list already reaches is not added twice.
  assert.equal(versions.filter((version) => version === "4.5.4").length, 1);
});

test("a project with no named releases at all renders none", () => {
  assert.deepEqual(namedReleasesFor("keyquorum"), []);
});

test("a development line numbers its builds in order and names the newest", () => {
  const line = developmentFor("flinstone");
  assert.ok(line !== undefined);
  const builds = line.builds.map((build) => build.build);
  assert.deepEqual(builds, builds.map((_, index) => index + 1));
  const dates = line.builds.map((build) => build.date);
  assert.deepEqual(dates, [...dates].sort());
  // The version line is what the project's own shell prints for the newest build.
  assert.equal(line.versionLine, `PRE ${line.version}, BUILD ${builds.length}`);
  assert.match(line.url, /^https:\/\/github\.com\/BPForbes\//);
});

test("a project with no development line has none", () => {
  assert.equal(developmentFor("qpu"), undefined);
  assert.equal(developmentFor("__proto__"), undefined);
});

test("the build switch keeps its view in the address and names the other view", async () => {
  const { buildFromSearch, searchForBuild, switchLabel } = await import("../modules/buildSwitch.js");
  assert.equal(buildFromSearch(""), "released");
  assert.equal(buildFromSearch("?build=develop"), "develop");
  assert.equal(buildFromSearch("?build=nonsense"), "released");
  assert.equal(searchForBuild("", "develop"), "?build=develop");
  assert.equal(searchForBuild("?build=develop", "released"), "");
  // Other parameters survive a switch either way.
  assert.equal(searchForBuild("?topic=kernel", "develop"), "?topic=kernel&build=develop");
  assert.equal(searchForBuild("?topic=kernel&build=develop", "released"), "?topic=kernel");
  // The label says what a press does, so it always names the other view.
  assert.equal(switchLabel("released"), "Switch to in development");
  assert.equal(switchLabel("develop"), "Switch to released");
});
