/**
 * The language charts, seen by everyone: every colour can be told from the page
 * it is drawn on, and the languages that meet in one chart can be told from
 * each other, with full sight and with each common colour blindness.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { PORTFOLIO } from "../modules/data.js";
import { foldLanguages } from "../modules/languageChart.js";
import { languageColor } from "../modules/languageColors.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const times = (matrix, vector) => matrix.map((row) => row.reduce((sum, one, at) => sum + one * vector[at], 0));

/** A colour as light: red, green and blue from 0 to 1, without the screen's gamma. */
const light = (hex) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4));

/** WCAG's contrast ratio. */
function contrast(one, other) {
  const [lighter, darker] = [one, other].map((hex) => times([[0.2126, 0.7152, 0.0722]], light(hex))[0]).sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

/** OKLab, where the same distance looks about equally large anywhere. */
function oklab(rgb) {
  const cones = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], rgb);
  return times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], cones.map(Math.cbrt));
}

/** What a colour becomes without one kind of cone (Machado, Oliveira and Fernandes, 2009). */
const BLINDNESS = {
  "no red cones": [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  "no green cones": [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  "no blue cones": [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const FULL_SIGHT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** How far apart two colours look, from 0 to about 100. */
function apart(one, other, sight) {
  const [a, b] = [one, other].map((hex) => oklab(times(sight, light(hex)).map((part) => Math.max(0, part))));
  return 100 * Math.hypot(...a.map((part, at) => part - b[at]));
}

test("every language colour can be told from the page, in both themes", () => {
  const [, onLight, onDark] = /--surface-page: light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/.exec(read("css/styles.css"));
  const tail = foldLanguages(Array.from({ length: 12 }, (_, at) => ({ name: `L${at}`, pct: 1, color: "#000000" }))).at(-1);
  assert.equal(tail.name, "Other");
  const colours = [...read("modules/languageColors.js").matchAll(/"(#[0-9a-f]{6})"/gi)].map(([, hex]) => hex).concat(tail.color);
  assert.ok(colours.length > 30, "the table was not found");
  const faint = colours.flatMap((hex) => [onLight, onDark].filter((page) => contrast(hex, page) < 3).map((page) => `${hex} on ${page}: ${contrast(hex, page).toFixed(2)}`));
  assert.deepEqual(faint, []);
});

test("the split written by hand uses the colours of the table", () => {
  const other = Object.entries(PORTFOLIO.languages).flatMap(([project, langs]) =>
    langs.filter(({ name, color }) => color !== languageColor(name)).map(({ name, color }) => `${project}: ${name} is ${color}, not ${languageColor(name)}`));
  assert.deepEqual(other, []);
});

test("languages that meet in one chart stay apart, for colour-blind readers too", () => {
  const problems = [];
  for (const [project, langs] of Object.entries(PORTFOLIO.languages)) {
    langs.forEach((one, at) => {
      for (const other of langs.slice(at + 1)) {
        const pair = `${project}: ${one.name} and ${other.name}`;
        // Side by side on the ring, or anywhere in it.
        const neighbours = langs[at + 1] === other || (at === 0 && other === langs.at(-1));
        if (apart(one.color, other.color, FULL_SIGHT) < (neighbours ? 15 : 13)) problems.push(pair);
        for (const [name, sight] of Object.entries(BLINDNESS)) {
          // The legend names every colour in the order of the ring, so these may come closer.
          if (apart(one.color, other.color, sight) < 6) problems.push(`${pair}, with ${name}`);
        }
      }
    });
  }
  assert.deepEqual(problems, []);
});
