/**
 * The animated sprint on the DevOps team page (src/sprint.ts).
 *
 * The page authors the steps; these tests hold them to the DevOps tool's own
 * rules, so the figure cannot show a move that its goal board would refuse.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  BOARD_STATES,
  LOOP_STOPS,
  isLegalMove,
  parseGoals,
  parseStep,
  readingTime,
  travel,
  travelBetween,
} from "../modules/sprint.js";

const html = await readFile(new URL("../projects/devops-team/index.html", import.meta.url), "utf8");
const figure = html.slice(html.indexOf("data-sprint "), html.indexOf("</figure>"));
const items = [...figure.matchAll(/<li data-stop="([^"]*)" data-day="([^"]*)" data-goals="([^"]*)"( data-sent-back)?>/g)];
const steps = items.map(([, stop, day, goals, back]) => ({ ...parseStep(stop, day, goals), back: back !== undefined }));

test("every step on the page parses", () => {
  assert.ok(steps.length > 1);
  for (const step of steps) assert.ok(step.goals instanceof Map);
});

test("no goal makes a move the board would refuse", () => {
  for (let at = 1; at < steps.length; at += 1) {
    for (const [goal, state] of steps[at].goals) {
      const from = steps[at - 1].goals.get(goal);
      assert.ok(isLegalMove(from, state), `step ${at + 1}: ${goal} goes from ${from} to ${state}`);
    }
  }
});

test("a step is marked sent back exactly when the followed goal goes back", () => {
  for (let at = 1; at < steps.length; at += 1) {
    const from = BOARD_STATES.indexOf(steps[at - 1].goals.get("a"));
    const to = BOARD_STATES.indexOf(steps[at].goals.get("a"));
    assert.equal(steps[at].back, to < from, `step ${at + 1}`);
  }
  assert.equal(steps.filter((step) => step.back).length, 1);
});

test("days run forward from 1 to 10, and only the last step starts a new sprint", () => {
  const days = steps.map((step) => step.day);
  const sprint = days.slice(0, -1);
  assert.equal(sprint[0], 1);
  assert.equal(sprint.at(-1), 10);
  assert.deepEqual(sprint, [...sprint].sort((a, b) => a - b));
  assert.equal(days.at(-1), 1);
});

test("the picture without script has every stop, column, day and goal, as the last step leaves them", () => {
  const all = (pattern) => [...figure.matchAll(pattern)].map((match) => match[1]);
  assert.deepEqual(all(/data-loop-stop="([^"]+)"/g).sort(), Object.keys(LOOP_STOPS).sort());
  assert.deepEqual(all(/data-board-state="([^"]+)"/g), [...BOARD_STATES]);
  assert.equal(all(/<li (data-sprint-day)/g).length, 10);
  const last = steps.at(-1).goals;
  assert.deepEqual(all(/data-goal="([^"]+)"/g).sort(), [...last.keys()].sort());
  for (const [goal, state] of last) {
    const column = figure.slice(figure.indexOf(`data-board-state="${state}"`));
    assert.ok(column.slice(0, column.indexOf("</ul>")).includes(`data-goal="${goal}"`), goal);
  }
});

test("the controls are hidden until the script shows them", () => {
  assert.match(figure, /data-sprint-controls[^>]* hidden>/);
  assert.match(figure, /data-sprint-count hidden>/);
});

test("the board's rules: one state forward, or back from a judging state", () => {
  assert.ok(isLegalMove("backlog", "ready"));
  assert.ok(isLegalMove("qa", "qa"));
  assert.ok(isLegalMove("qa", "in_progress"));
  assert.ok(!isLegalMove("in_progress", "qa"));
  assert.ok(!isLegalMove("done", "in_progress"));
  assert.ok(!isLegalMove("ready", "backlog"));
});

test("work moves forward round the loop and a send-back runs backward", () => {
  assert.ok(travel("code", "review", false) > 0);
  assert.ok(travel("learn", "plan", false) > 0);
  assert.ok(travel("qa", "code", true) < 0);
  assert.equal(travel("approve", "approve", false), 0);
});

test("going back a step undoes the move that led to it", () => {
  const route = steps.map(({ stop, back }) => ({ stop, sentBack: back }));
  for (let at = 1; at < route.length; at += 1) {
    const there = travelBetween(route, at - 1, at);
    assert.equal(there + travelBetween(route, at, at - 1), 0, `step ${at + 1}`);
  }
  // Learn to plan crosses the loop's seam: a short move each way, not a lap.
  const last = route.length - 1;
  assert.ok(Math.abs(travelBetween(route, last, last - 1) + 0.2) < 1e-9);
  assert.equal(travelBetween(route, last, 0), 0);
});

test("malformed steps are refused", () => {
  assert.equal(parseStep("deploy", "1", "a:done"), undefined);
  assert.equal(parseStep("plan", "0", "a:done"), undefined);
  assert.equal(parseStep("plan", "1", "a:shipped"), undefined);
  assert.equal(parseGoals("a"), undefined);
});

test("a longer step stays up longer, and none less than the floor", () => {
  assert.equal(readingTime("Short"), 3800);
  assert.ok(readingTime("word ".repeat(30)) > readingTime("word ".repeat(12)));
});
