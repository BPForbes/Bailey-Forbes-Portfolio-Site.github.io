import assert from "node:assert/strict";
import { test } from "node:test";

import { formatDate, formatSpan } from "../modules/dates.js";

test("a date reads the same everywhere on the site", () => {
  assert.equal(formatDate("2026-10-20"), "20 Oct 2026");
  assert.equal(formatDate("2026-09-05"), "5 Sep 2026");
  assert.equal(formatDate("2021-08"), "Aug 2021", "work recorded by the month has no day to show");
});

test("a date it cannot read is shown as it came", () => {
  for (const text of ["", "soon", "2026", "2026-13-01"]) assert.equal(formatDate(text), text);
});

test("a span says each part once", () => {
  assert.equal(formatSpan("2026-05-12", null), "12 May 2026");
  assert.equal(formatSpan("2026-05-12", "2026-05-12"), "12 May 2026");
  assert.equal(formatSpan("2026-05-18", "2026-05-19"), "18–19 May 2026");
  assert.equal(formatSpan("2026-04-30", "2026-05-02"), "30 Apr – 2 May 2026");
  assert.equal(formatSpan("2025-12-30", "2026-01-02"), "30 Dec 2025 – 2 Jan 2026");
  assert.equal(formatSpan("2021-08", "2022-05"), "Aug 2021 – May 2022");
  assert.equal(formatSpan("2026-05-12", "later"), "12 May 2026", "an end it cannot read is left out");
});
