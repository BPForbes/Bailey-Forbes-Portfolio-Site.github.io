/**
 * The home page says its stars are the real ones. These checks hold the sums to
 * that: a worked example from the book they come from, and stars whose place in
 * the sky over Sellersburg anybody can look up.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { bearingOf, flatten, siderealTime, stars } from "../modules/stars.js";

const near = (actual, expected, by, what) => assert.ok(Math.abs(actual - expected) <= by, `${what}: ${actual}, expected ${expected}`);
const POLARIS = { ra: 37.95, dec: 89.26 };
const SIRIUS = { ra: 101.29, dec: -16.72 };
const HOURS = Array.from({ length: 96 }, (_, quarter) => new Date(Date.UTC(2027, 0, 1, 0, quarter * 15)));

test("sidereal time agrees with Meeus, example 12.b", () => {
  near(siderealTime(new Date("1987-04-10T19:21:00Z")), 128.7378734, 0.0005, "Greenwich, 10 April 1987, 19:21 UT");
});

test("Polaris keeps to the north, as high as Sellersburg is far from the equator", () => {
  for (const when of HOURS) {
    const { altitude, azimuth } = bearingOf(POLARIS, when);
    near(altitude, 38.4, 1, "altitude");
    near(((azimuth + 180) % 360) - 180, 0, 1.2, "azimuth");
  }
});

test("Sirius is highest due south, at 34.9 degrees, and rises in the south-east", () => {
  const day = HOURS.map((when) => bearingOf(SIRIUS, when));
  const top = day.reduce((best, one) => (one.altitude > best.altitude ? one : best));
  near(top.altitude, 34.9, 0.2, "altitude");
  near(top.azimuth, 180, 3, "azimuth");
  const rising = day.find(({ altitude }, index) => altitude > 0 && (day.at(index - 1)?.altitude ?? 1) <= 0);
  assert.ok(rising && rising.azimuth > 90 && rising.azimuth < 135, `rises at ${rising?.azimuth}`);
});

test("looking south, east is on the left and up is up", () => {
  const south = { altitude: 38, azimuth: 180 };
  assert.deepEqual(flatten(south, south)?.map((one) => Math.round(one * 1e9)), [0, 0]);
  assert.ok(flatten({ altitude: 38, azimuth: 120 }, south)[0] < 0);
  assert.ok(flatten({ altitude: 60, azimuth: 180 }, south)[1] > 0);
  assert.equal(flatten({ altitude: 10, azimuth: 0 }, south), undefined);
});

test("the list holds the bright stars, brightest first, and none that never rises there", () => {
  assert.equal(stars.length, 286);
  assert.deepEqual(stars[0], { ra: 101.3, dec: -16.7, magnitude: -1.4 });
  assert.ok(stars.every((star, index) => index === 0 || star.magnitude >= stars[index - 1].magnitude));
  assert.ok(stars.every(({ dec }) => dec > 38.398 - 90));
});
