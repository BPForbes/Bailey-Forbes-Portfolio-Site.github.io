import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerification, EMAIL_ACTION } from "../modules/turnstile.js";

/** A stand-in for the Turnstile API: one widget whose callbacks the test fires. */
function fakeTurnstile() {
  const fake = { renders: [], resets: 0, options: undefined };
  fake.api = {
    render(element, options) { fake.renders.push(element); fake.options = options; return "widget-1"; },
    reset(id) { assert.equal(id, "widget-1"); fake.resets += 1; },
  };
  return fake;
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("one widget, with the action both Workers accept", async () => {
  const fake = fakeTurnstile();
  const element = {};
  const verification = createVerification(Promise.resolve(fake.api), element);
  await settle();
  assert.deepEqual(fake.renders, [element]);
  assert.equal(fake.options.action, EMAIL_ACTION);
  assert.equal(EMAIL_ACTION, "contact");
  assert.equal(verification.state, "loading");
});

test("a token is handed out once, then the widget renews it", async () => {
  const fake = fakeTurnstile();
  const verification = createVerification(Promise.resolve(fake.api), {});
  const states = [];
  verification.onChange((state) => states.push(state));
  await settle();
  fake.options.callback("token-a");
  assert.equal(verification.state, "ready");
  assert.equal(await verification.take(), "token-a");
  assert.equal(fake.resets, 1);
  assert.equal(verification.state, "pending");
  fake.options.callback("token-b");
  assert.equal(await verification.take(), "token-b");
  assert.deepEqual(states, ["ready", "pending", "ready", "pending"]);
});

test("a second spend in one submit waits for the next token", async () => {
  const fake = fakeTurnstile();
  const verification = createVerification(Promise.resolve(fake.api), {});
  await settle();
  fake.options.callback("token-a");
  assert.equal(await verification.take(), "token-a");
  const second = verification.take();
  fake.options.callback("token-b");
  assert.equal(await second, "token-b");
  assert.equal(fake.resets, 2);
  assert.equal(verification.state, "pending");
});

test("no token: a wait times out, and a failure answers at once", async () => {
  const fake = fakeTurnstile();
  const verification = createVerification(Promise.resolve(fake.api), {});
  await settle();
  assert.equal(await verification.take(5), undefined);
  const waiting = verification.take();
  fake.options["error-callback"]();
  assert.equal(await waiting, undefined);
  assert.equal(verification.state, "unavailable");
  assert.equal(await verification.take(), undefined);
});

test("an expired token is not handed out", async () => {
  const fake = fakeTurnstile();
  const verification = createVerification(Promise.resolve(fake.api), {});
  await settle();
  fake.options.callback("token-a");
  fake.options["expired-callback"]();
  assert.equal(verification.state, "expired");
  assert.equal(await verification.take(5), undefined);
});

test("a script that cannot load leaves the forms unavailable", async () => {
  const verification = createVerification(Promise.reject(new Error("blocked")), {});
  await settle();
  assert.equal(verification.state, "unavailable");
  assert.equal(await verification.take(), undefined);
});

test("a widget that cannot render leaves the forms unavailable and answers waiting submissions", async () => {
  const api = { render() { throw new Error("Invalid sitekey"); }, reset() {} };
  const verification = createVerification(Promise.resolve(api), {});
  const waiting = verification.take(60000);
  await settle();
  assert.equal(verification.state, "unavailable");
  assert.equal(await waiting, undefined);
});
