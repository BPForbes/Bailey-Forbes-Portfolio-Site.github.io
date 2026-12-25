/**
 * The newsletter's topic choice (src/newsletter-mirror.ts): it copies the page's topic
 * filter until the reader edits it, maps topics to projects and roles with the filter's
 * OR match, and the request body the form sends (src/newsletter-api.ts) carries the
 * fields the newsletter Worker reads.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  canonicalTopics,
  matchingIds,
  mirrorMatches,
  mirrorOnEdit,
  mirrorOnFilter,
  mirrorReset,
  projectChoice,
  restoredTicks,
} from "../modules/newsletter-mirror.js";
import { choiceBody, choiceRowsOf, freshManageToken } from "../modules/newsletter-api.js";
import { ROLE_LABELS, TOPIC_LABELS, chosenIds } from "../newsletter-worker/topics.mjs";

const home = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");

/** `{ id, topics }` for every article whose opening tag matches `opening`, from the home page's chips. */
function tagged(opening, idOf) {
  const items = [];
  const pattern = new RegExp(`<article ${opening}[^>]*>([\\s\\S]*?)</article>`, "g");
  for (const match of home.matchAll(pattern)) {
    const id = idOf(match[0]);
    const topics = [...match[1].matchAll(/class="chip" data-topic="([^"]+)"/g)].map((chip) => chip[1]);
    items.push({ id, topics });
  }
  return items;
}
const roles = tagged('id="role-[^"]+"', (tag) => /id="(role-[^"]+)"/.exec(tag)[1]);
const projects = tagged("data-filter-item data-newsletter-project=\"[^\"]+\"", (tag) => /data-newsletter-project="([^"]+)"/.exec(tag)[1]);

test("the mirror copies the filter, in canonical order, until the reader edits it", () => {
  let m = mirrorReset(["react", "c", "nope"]);
  assert.deepEqual(m, { selected: ["c", "react"], edited: false });
  m = mirrorOnFilter(m, ["rust"]);
  assert.deepEqual(m, { selected: ["rust"], edited: false });
  m = mirrorOnEdit(m, "c", true);
  assert.deepEqual(m, { selected: ["c", "rust"], edited: true });
  const after = mirrorOnFilter(m, ["java"]);
  assert.equal(after, m, "an edited choice ignores the filter");
  m = mirrorOnEdit(m, "rust", false);
  assert.deepEqual(m, { selected: ["c"], edited: true });
  assert.deepEqual(mirrorReset(["java"]), { selected: ["java"], edited: false });
});

test("mirrorMatches compares the boxes with the filter regardless of order", () => {
  assert.equal(mirrorMatches(mirrorReset(["c", "react"]), ["react", "c"]), true);
  assert.equal(mirrorMatches(mirrorOnEdit(mirrorReset(["c", "react"]), "c", false), ["c", "react"]), false);
  assert.equal(mirrorMatches(mirrorReset([]), []), true);
  assert.deepEqual(canonicalTopics(["typescript", "c", "c"]), ["c", "typescript"]);
});

test("the home page's roles and release tiles are what the Worker knows", () => {
  assert.deepEqual(roles.map((role) => role.id).sort(), Object.keys(ROLE_LABELS).sort());
  assert.ok(roles.every((role) => role.topics.length > 0), "every role carries a topic");
  assert.deepEqual(projects.map((project) => project.id), ["flinstone", "qpu", "keyquorum", "homework-central", "devops-team"]);
});

test("roles and projects match any chosen topic; no topic is everything", () => {
  assert.equal(matchingIds(roles, []), undefined);
  assert.equal(matchingIds(projects, []), undefined);
  for (const topic of ["csharp", "typescript", "ci-cd"]) {
    assert.ok(matchingIds(roles, [topic]).includes("role-baker-hill-intern"), `${topic} includes the internship`);
  }
  assert.deepEqual(matchingIds(roles, ["ci-cd"]), ["role-baker-hill-intern"]);
  assert.deepEqual(matchingIds(roles, ["kotlin", "security"]), ["role-emr-client-project", "role-iu-homework-central-tutor"]);
  assert.deepEqual(matchingIds(roles, ["quantum"]), []);
  // Each result is a list the Worker accepts.
  assert.deepEqual(chosenIds(matchingIds(roles, ["csharp"]), ROLE_LABELS), matchingIds(roles, ["csharp"]));
});

test("the request body carries kinds, topics, and only the lists that narrow", () => {
  assert.deepEqual(choiceBody({ kinds: ["projects"] }), { kinds: ["projects"], topics: [] });
  assert.deepEqual(
    choiceBody({ kinds: ["projects", "experience"], topics: ["c", "react"], projects: ["flinstone", "qpu"], roles: ["role-homework-central-migration"] }),
    { kinds: ["projects", "experience"], topics: ["c", "react"], projects: ["flinstone", "qpu"], roles: ["role-homework-central-migration"] },
  );
  // A list for a kind that is off is not sent.
  assert.deepEqual(choiceBody({ kinds: ["experience"], topics: ["c"], projects: ["flinstone"], roles: ["role-baker-hill-intern"] }),
    { kinds: ["experience"], topics: ["c"], roles: ["role-baker-hill-intern"] });
  assert.deepEqual(choiceBody({ kinds: ["projects"], topics: ["ci-cd"], projects: ["flinstone"], roles: ["role-baker-hill-intern"] }),
    { kinds: ["projects"], topics: ["ci-cd"], projects: ["flinstone"] });
  // Every topic the form can send is one the Worker knows.
  for (const id of canonicalTopics(Object.keys(TOPIC_LABELS))) assert.ok(Object.hasOwn(TOPIC_LABELS, id));
  assert.deepEqual(chosenIds(["react", "c"], TOPIC_LABELS), ["c", "react"]);
});

test("the preferences page shows only well-formed choice rows from the answer", () => {
  const rows = [["Topics", "C, React"], ["Experience", "All"], ["Projects", "None"]];
  assert.deepEqual(choiceRowsOf({ choice: { rows } }), rows);
  assert.deepEqual(choiceRowsOf({}), []);
  assert.deepEqual(choiceRowsOf({ choice: { rows: "Topics" } }), []);
  assert.deepEqual(choiceRowsOf({ choice: { rows: [["Topics"], ["Projects", 3], ["Experience", "All"]] } }), [["Experience", "All"]]);
});

test("newsletter code only listens to the topic filter: it never dispatches it or writes the address's query", () => {
  for (const file of ["newsletter.ts", "newsletter-mirror.ts", "newsletter-api.ts"]) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /dispatchEvent|pushState|location\.(search|href)\s*=|searchParams\.(set|append|delete)/, file);
    // The one history write strips the manage token and keeps the query as it is.
    for (const match of source.matchAll(/replaceState\(([^;]*)\)/g)) assert.match(match[1], /window\.location\.search/, file);
  }
});

test("a save's fresh manage token is used only when it has the signed shape", () => {
  assert.equal(freshManageToken({ manage: "eyJwIjoibSJ9.c2ln-_" }), "eyJwIjoibSJ9.c2ln-_");
  assert.equal(freshManageToken({}), undefined);
  for (const manage of ["", "no-dot", "a.b.c", "a.b\"><x>", "a b.c", 3, `${"a".repeat(2048)}.b`]) assert.equal(freshManageToken({ manage }), undefined, String(manage));
});

test("projects ticked by name add to the projects the topics match, in page order", () => {
  assert.equal(projectChoice(projects, [], []), undefined, "nothing chosen is every project");
  assert.deepEqual(projectChoice(projects, [], ["qpu"]), ["qpu"]);
  assert.deepEqual(projectChoice(projects, ["ci-cd"], []), ["devops-team"]);
  assert.deepEqual(projectChoice(projects, ["ci-cd"], ["qpu"]), ["qpu", "devops-team"]);
  assert.deepEqual(projectChoice(projects, ["ci-cd"], ["devops-team"]), ["devops-team"]);
  assert.deepEqual(projectChoice(projects, [], ["nope"]), [], "an unknown id is never sent");
});

test("a stored subscription ticks only the projects its topics do not account for", () => {
  const older = ["flinstone", "qpu", "keyquorum", "homework-central"];
  assert.deepEqual(restoredTicks(projects, [], [...older, "devops-team"], true), []);
  assert.deepEqual(restoredTicks(projects, [], older, false), older, "a reader from before DevOps keeps it off");
  assert.deepEqual(projectChoice(projects, [], restoredTicks(projects, [], older, false)), older);
  assert.deepEqual(restoredTicks(projects, ["ci-cd"], ["qpu", "devops-team"], false), ["qpu"]);
  assert.deepEqual(restoredTicks(projects, [], [], false), [], "experience updates only");
});
