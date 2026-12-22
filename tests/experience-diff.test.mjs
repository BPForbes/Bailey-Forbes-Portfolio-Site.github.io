import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { diffExperience, parseExperience } from "../scripts/lib/experience-diff.mjs";

const EVENT_ID = /^[A-Za-z0-9:._#/-]{1,200}$/;
const SVG = '<svg class="icon" viewBox="0 0 8 8" aria-hidden="true"><path d="M0 0h8"/></svg>';

function figure(value, label) {
  return `<div><dt>${value}</dt><dd>${label}</dd></div>`;
}

function role({ id = "role-alpha", title = "Engineer", org = "Acme", when = "2020 – 2021",
  bullets = ["Built things."], chips = [["csharp", "C#"]], svg = SVG, idAttr } = {}) {
  const idPart = idAttr ?? (id ? ` id="${id}"` : "");
  return `<article${idPart} data-filter-item class="entry">
    <div class="entry-head"><div><h3>${svg}${title}</h3><p class="org">${org}</p></div>
    <p class="when">${when}</p></div>
    <ul>${bullets.map((b) => `<li>${b}</li>`).join("")}</ul>
    <div class="chips entry-chips">${chips.map(([t, l]) => `<span class="chip" data-topic="${t}">${l}</span>`).join("")}</div>
  </article>`;
}

function page({ figures = [["16,000", "Members"], ["17", "Releases through <span data-project-version=\"x\">5.2.2</span>"]],
  roles = [role()] } = {}) {
  return `<html><body><section id="experience" aria-labelledby="t">
    <h2 id="t">Experience</h2>
    <dl class="stat-list">${figures.map(([v, l]) => figure(v, l)).join("")}</dl>
    <p class="source-note">Compiled <time>1 Dec</time>.</p>
    <div class="experience">${roles.join("")}</div>
  </section><section id="other"><p>x</p></section></body></html>`;
}

const diff = (beforeHtml, afterHtml) =>
  diffExperience(parseExperience(beforeHtml), parseExperience(afterHtml));

test("a new role is announced whole", () => {
  const { events, removed } = diff(page(), page({ roles: [role(), role({ id: "role-beta", title: "Lead" })] }));
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "role-added");
  assert.equal(events[0].roleId, "role-beta");
  assert.equal(events[0].role.title, "Lead");
  assert.match(events[0].id, /^experience:[0-9a-f]{12}:role-beta:role-added$/);
  assert.match(events[0].id, EVENT_ID);
  assert.deepEqual(removed, []);
});

test("a changed bullet carries its new text", () => {
  const { events } = diff(page(), page({ roles: [role({ bullets: ["Built better things."] })] }));
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "role-updated");
  assert.deepEqual(events[0].changes.bullets, { added: [], changed: ["Built better things."] });
  assert.equal(events[0].changes.when, false);
});

test("new bullets are found by set difference", () => {
  const { events } = diff(page(), page({ roles: [role({ bullets: ["Built things.", "Shipped it."] })] }));
  assert.deepEqual(events[0].changes.bullets, { added: ["Shipped it."], changed: [] });
});

test("changed dates set the when flag", () => {
  const { events } = diff(page(), page({ roles: [role({ when: "2020 – 2022" })] }));
  assert.equal(events[0].changes.when, true);
  assert.equal(events[0].changes.title, false);
  assert.equal(events[0].role.when, "2020 – 2022");
});

test("an added chip is reported", () => {
  const chips = [["csharp", "C#"], ["react", "React"]];
  const { events } = diff(page(), page({ roles: [role({ chips })] }));
  assert.deepEqual(events[0].changes.chips.added, [{ topic: "react", label: "React" }]);
});

test("a changed figure value under the same label is a change", () => {
  const figures = [["16,500", "Members"], ["17", "Releases through <span data-project-version=\"x\">5.2.2</span>"]];
  const { events } = diff(page(), page({ figures }));
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, "figures");
  assert.deepEqual(events[0].figures.map(({ value, label }) => ({ value, label })), [
    { value: "16,500", label: "Members" },
  ]);
  assert.match(events[0].id, /^experience:[0-9a-f]{12}:figures:figures$/);
});

test("a version sync alone is not an update, yet events keep the real text", () => {
  const bumped = [["16,000", "Members"], ["17", "Releases through <span data-project-version=\"x\">5.3.0</span>"]];
  assert.equal(diff(page(), page({ figures: bumped })).events.length, 0);
  const both = [["16,001", "Members"], ["18", "Releases through <span data-project-version=\"x\">5.3.0</span>"]];
  const { events } = diff(page(), page({ figures: both }));
  assert.equal(events[0].figures[1].label, "Releases through 5.3.0");
});

test("whitespace and markup-only differences make no event", () => {
  const spaced = page().replace(/<li>Built things\.<\/li>/, "<li>\n   Built\n   things.  </li>");
  assert.equal(diff(page(), spaced).events.length, 0);
  const wrapped = page().replace("Built things.", "Built <em>things</em>.");
  assert.equal(diff(page(), wrapped).events.length, 0);
});

test("entity-only differences make no event", () => {
  const plain = page({ roles: [role({ bullets: ["Tom & Jerry — done."] })] });
  const encoded = page({ roles: [role({ bullets: ["Tom &amp; Jerry &mdash; done."] })] });
  const numeric = page({ roles: [role({ bullets: ["Tom &#38; Jerry &#x2014; done."] })] });
  assert.equal(diff(plain, encoded).events.length, 0);
  assert.equal(diff(plain, numeric).events.length, 0);
});

test("an icon-only change makes no event", () => {
  const other = '<svg class="icon" viewBox="0 0 9 9"><path d="M1 1h9"/></svg>';
  assert.equal(diff(page(), page({ roles: [role({ svg: other })] })).events.length, 0);
});

test("a removed role makes no event and is listed in removed", () => {
  const two = page({ roles: [role(), role({ id: "role-beta" })] });
  const { events, removed } = diff(two, page());
  assert.equal(events.length, 0);
  assert.deepEqual(removed.map((r) => r.id), ["role-beta"]);
});

test("no baseline means no events", () => {
  const after = parseExperience(page());
  assert.deepEqual(diffExperience(null, after), { events: [], removed: [] });
  assert.deepEqual(diffExperience({ figures: [], roles: [] }, after), { events: [], removed: [] });
});

test("a role without an id throws", () => {
  assert.throws(() => parseExperience(page({ roles: [role({ id: null })] })), /experience entry has no id/);
});

test("a duplicate id throws", () => {
  assert.throws(() => parseExperience(page({ roles: [role(), role()] })), /duplicate/);
});

test("an id that is not role-<slug> throws", () => {
  assert.throws(() => parseExperience(page({ roles: [role({ id: "Role_One" })] })), /does not match/);
});

test("unexpected structure throws instead of guessing", () => {
  const noHeading = page().replace(/<h3>.*?<\/h3>/s, "");
  assert.throws(() => parseExperience(noHeading), /unexpected structure/);
  assert.throws(() => parseExperience(page().replace("</ul>", "")), /unexpected structure/);
  assert.throws(() => parseExperience("<p>nothing</p>"), /unexpected structure/);
});

test("several events can come from one change", () => {
  const before = page({ roles: [role(), role({ id: "role-beta" })] });
  const after = page({
    figures: [["16,500", "Members"]],
    roles: [role({ when: "2020 – 2023" }), role({ id: "role-beta" }), role({ id: "role-gamma" })],
  });
  const { events } = diff(before, after);
  assert.deepEqual(events.map((e) => e.kind).sort(), ["figures", "role-added", "role-updated"]);
  assert.equal(new Set(events.map((e) => e.id)).size, 3);
});

test("event ids repeat for the same change and differ for a later edit", () => {
  const first = diff(page(), page({ roles: [role({ when: "2020 – 2022" })] })).events[0].id;
  const again = diff(page(), page({ roles: [role({ when: "2020 – 2022" })] })).events[0].id;
  const later = diff(page(), page({ roles: [role({ when: "2020 – 2024" })] })).events[0].id;
  assert.equal(first, again);
  assert.notEqual(first, later);
});

test("the real home page parses into four roles and four figures", () => {
  const html = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");
  const parsed = parseExperience(html);
  assert.equal(parsed.figures.length, 4);
  assert.deepEqual(parsed.roles.map((r) => r.id), [
    "role-homework-central-migration",
    "role-baker-hill-intern",
    "role-emr-client-project",
    "role-iu-homework-central-tutor",
  ]);
  assert.equal(parsed.roles[2].orgHref, "/projects/emr/");
  assert.equal(parsed.roles[1].bullets.length, 4);
  assert.deepEqual(diffExperience(parsed, parsed), { events: [], removed: [] });
});

test("a character reference for NUL or beyond Unicode is refused, not decoded", () => {
  for (const reference of ["&#0;", "&#x110000;"]) {
    assert.throws(() => parseExperience(page({ roles: [role({ bullets: [reference] })] })), /character reference/);
  }
});
