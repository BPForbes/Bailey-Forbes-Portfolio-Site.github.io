/** Where the "What if" demo's model comes from, and how it is taken out again (src/whatif-host.ts). */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { prebuiltAppConfig } from "@mlc-ai/web-llm";
import { MODEL } from "../modules/whatif-model.js";
import { MODEL_ID, SETTINGS, SOURCES, forget, loadFromFirst, troubleIn } from "../modules/whatif-host.js";

const [pages, face] = SOURCES;
const down = () => { throw new TypeError("Failed to fetch"); };

/** Run a load, and note which address was asked for what. */
async function run({ held = [], up = [pages, face], load = () => {} } = {}) {
  const seen = [];
  const from = loadFromFirst(SOURCES, {
    holds: async (source) => held.includes(source),
    answers: async (source) => { seen.push(`ask ${SOURCES.indexOf(source)}`); return up.includes(source) || down(); },
    load: async (source) => { seen.push(`load ${SOURCES.indexOf(source)}`); return load(source); },
  });
  return { seen, from: await from.catch((error) => error) };
}

test("the owner's site comes first, and Hugging Face only when it fails", async () => {
  assert.deepEqual(await run(), { seen: ["ask 0", "load 0"], from: pages });
  assert.deepEqual(await run({ up: [] }), { seen: ["ask 0", "load 1"], from: face });
  assert.deepEqual(await run({ load: (source) => source === pages && down() }), { seen: ["ask 0", "load 0", "load 1"], from: face });
});

test("a copy the browser already holds is used, wherever it came from", async () => {
  assert.deepEqual(await run({ held: [face] }), { seen: ["load 1"], from: face });
  assert.deepEqual(await run({ held: [pages], up: [] }), { seen: ["load 0"], from: pages });
});

test("a full disk or a small graphics card is not tried a second time", async () => {
  for (const words of ["QuotaExceededError: x", "DeviceLostError: x", "odd"]) {
    const { seen, from } = await run({ load: () => { throw new Error(words); } });
    assert.deepEqual(seen, ["ask 0", "load 0"], words);
    assert.match(from.message, new RegExp(words));
  }
  const { from } = await run({ load: down });
  assert.match(from.message, /Failed to fetch/);
});

test("each browser's words for a failed download are known as one", () => {
  for (const said of ["TypeError: Failed to fetch", "TypeError: Load failed", "NetworkError when attempting to fetch resource.",
    "NetworkError: Failed to execute 'add' on 'Cache': Cache.add() encountered a network error", "TypeError: Failed to execute 'add' on 'Cache': Request failed"]) {
    assert.equal(troubleIn(said), "download", said);
  }
  assert.equal(troubleIn("QuotaExceededError: Failed to execute 'add' on 'Cache': Quota exceeded."), "room");
});

/** As much of the browser's cache as `forget` uses. */
function store(files) {
  const all = new Map(Object.entries(files).map(([name, urls]) => [name, new Set(urls)]));
  return {
    left: () => Object.fromEntries([...all].map(([name, urls]) => [name, [...urls]])),
    has: async (name) => all.has(name),
    delete: async (name) => all.delete(name),
    open: async (name) => ({
      keys: async () => [...all.get(name)].map((url) => ({ url })),
      delete: async ({ url }) => all.get(name).delete(url),
    }),
  };
}

test("removing takes every file from both addresses, without asking either, and nothing else", async () => {
  const files = { "webllm/model": [`${pages.address}a.bin`, `${face.address}a.bin`], "webllm/config": [`${pages.address}c.json`], "webllm/wasm": ["https://raw.example/x.wasm"], other: ["https://x/"] };
  const everything = store(files);
  await forget(everything);
  assert.deepEqual(everything.left(), { other: ["https://x/"] });
  // After a fallback only the half download goes. The library is the same file for both, and stays.
  const half = store(files);
  await forget(half, pages.address);
  assert.deepEqual(half.left(), { ...files, "webllm/model": [`${face.address}a.bin`], "webllm/config": [] });
  await forget(store({}), pages.address);
});

test("the model needs the memory the page says and no 16-bit numbers, and starts its answers without a thought", async () => {
  assert.equal(SETTINGS.required_features, undefined);
  assert.ok(SETTINGS.vram_required_MB <= MODEL.memory * 1000, `${SETTINGS.vram_required_MB}`);
  assert.equal(SETTINGS.overrides.conv_template.role_empty_sep, "\n<think></think>");
  // Once the installed WebLLM lists the model, its own entry should replace SETTINGS, all but `role_empty_sep`.
  assert.equal(prebuiltAppConfig.model_list.find(({ model_id }) => model_id === MODEL_ID), undefined);
  assert.match(face.address, new RegExp(`/mlc-ai/${MODEL_ID}/resolve/[0-9a-f]{40}/$`));
  // WebLLM adds `resolve/main/` to any other address, so ours has to hold a `/resolve/` folder.
  for (const { address } of SOURCES) assert.match(address, /^https:\/\/.+\/resolve\/.+\/$/);
  assert.equal(new Set(SOURCES.map(({ id }) => id)).size, SOURCES.length);
  const worker = await readFile(new URL("../src/whatif-worker.ts", import.meta.url), "utf8");
  assert.match(worker, /new MLCEngine\(\{ appConfig \}\)/);
});
