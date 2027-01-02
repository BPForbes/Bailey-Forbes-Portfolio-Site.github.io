import assert from "node:assert/strict";
import test from "node:test";

import { whenNear } from "../modules/near.js";

/** A browser's IntersectionObserver, driven by hand. */
function watching() {
  const seen = [];
  globalThis.IntersectionObserver = class {
    constructor(tell, options) { seen.push({ tell, options, places: [], watching: true }); this.at = seen.length - 1; }
    observe(place) { seen[this.at].places.push(place); }
    disconnect() { seen[this.at].watching = false; }
  };
  return seen;
}

test("a lab or a robot check starts once, when the visitor comes close", () => {
  const seen = watching();
  let starts = 0;
  whenNear("the forms", "100% 0px", () => { starts += 1; });
  const [watch] = seen;
  assert.deepEqual(watch.places, ["the forms"]);
  assert.equal(watch.options.rootMargin, "100% 0px");
  watch.tell([{ isIntersecting: false }]);
  assert.equal(starts, 0, "started while the visitor was far away");
  watch.tell([{ isIntersecting: false }, { isIntersecting: true }]);
  assert.equal(starts, 1);
  assert.equal(watch.watching, false, "still watching after it started");
});

test("a browser that cannot tell how close it is starts at once", () => {
  delete globalThis.IntersectionObserver;
  let starts = 0;
  whenNear("the forms", "100% 0px", () => { starts += 1; });
  assert.equal(starts, 1);
});
