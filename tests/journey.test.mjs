/**
 * What a move between two pages was (src/journey.ts): the page transition asks
 * it which project travels along, and which way to slide.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { isPlace, projectAt, projectBetween, wentBack } from "../modules/journey.js";

const at = (path) => `https://bailey-forbes.com${path}`;
const HOME = at("/home/");
const INDEX = at("/projects/");
const KEYQUORUM = at("/projects/keyquorum/");
const FLINSTONE = at("/projects/flinstone/");

test("a project's own page is about that project, and no other page is", () => {
  assert.equal(projectAt(KEYQUORUM), "keyquorum");
  assert.equal(projectAt(at("/projects/homework-central/index.html")), "homework-central");
  assert.equal(projectAt(at("/projects/flinstone/?build=develop#live-lab")), "flinstone");
  for (const other of [HOME, INDEX, at("/projects/index.html"), at("/projects/keyquorum/releases/v0-1-0/"), at("/projects/keyquorum.html"), at("/")]) {
    assert.equal(projectAt(other), undefined, other);
  }
});

test("a move is about the project being opened, or else the one being left", () => {
  assert.equal(projectBetween({ from: INDEX, to: KEYQUORUM, steps: 0 }), "keyquorum");
  assert.equal(projectBetween({ from: KEYQUORUM, to: INDEX, steps: 0 }), "keyquorum");
  assert.equal(projectBetween({ from: KEYQUORUM, to: FLINSTONE, steps: 0 }), "flinstone");
  assert.equal(projectBetween({ from: HOME, to: INDEX, steps: 0 }), undefined);
});

test("with the Back button it is about the one being left: its name returns to its link", () => {
  assert.equal(projectBetween({ from: FLINSTONE, to: KEYQUORUM, steps: -1 }), "flinstone");
  assert.equal(projectBetween({ from: HOME, to: KEYQUORUM, steps: -1 }), "keyquorum");
  assert.equal(projectBetween({ from: KEYQUORUM, to: FLINSTONE, steps: 1 }), "flinstone");
});

test("back is the Back button, up a level, or the project before this one", () => {
  const went = (from, to, more = {}) => wentBack({ from, to, steps: 0, nextIsWhereYouWere: false, ...more });
  assert.equal(went(INDEX, KEYQUORUM), false);
  assert.equal(went(KEYQUORUM, INDEX), true);
  assert.equal(went(KEYQUORUM, HOME), true);
  assert.equal(went(HOME, INDEX), false);
  assert.equal(went(INDEX, HOME), false);
  assert.equal(went(at("/projects/index.html"), KEYQUORUM), false, "index.html is not a level of its own");
  assert.equal(went(KEYQUORUM, FLINSTONE), false);
  assert.equal(went(FLINSTONE, KEYQUORUM, { nextIsWhereYouWere: true }), true);
  // The browser's own history has the last word, whatever the addresses say.
  assert.equal(went(INDEX, KEYQUORUM, { steps: -1 }), true);
  assert.equal(went(KEYQUORUM, INDEX, { steps: 1 }), false);
  assert.equal(went(FLINSTONE, KEYQUORUM, { steps: 1, nextIsWhereYouWere: true }), false);
});

test("home, the projects and each project are places to jump between, and nothing else is", () => {
  for (const place of [HOME, INDEX, KEYQUORUM, at("/home/#contact"), at("/projects/qpu/index.html?topics=rust")]) assert.equal(isPlace(place), true, place);
  for (const other of [at("/"), at("/projects/flinstone/releases/5.2.2/"), at("/bailey-forbes-resume.pdf"), at("/404.html"), at("/homework/")]) assert.equal(isPlace(other), false, other);
});
