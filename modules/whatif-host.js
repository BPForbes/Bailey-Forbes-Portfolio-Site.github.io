const MODEL_ID = "Qwen2.5-Coder-1.5B-Instruct-q4f32_1-MLC";
const SOURCES = [
  { id: `${MODEL_ID}-pages`, address: "https://bpforbes.github.io/webllm-model/resolve/main/" },
  { id: MODEL_ID, address: `https://huggingface.co/mlc-ai/${MODEL_ID}/resolve/main/` }
];
function troubleIn(said) {
  if (/quota|storage is full/i.test(said)) return "room";
  if (/device ?lost|out ?of ?memory|OOM|maxBufferSize|maxStorageBufferBindingSize/i.test(said)) return "graphics";
  if (/fetch|network|load failed|did not load|cache/i.test(said)) return "download";
  return "other";
}
async function loadFromFirst(sources, { holds, answers, load }) {
  const held = await Promise.all(sources.map((source) => holds(source).catch(() => false)));
  const order = [...sources.filter((_, at) => held[at]), ...sources.filter((_, at) => !held[at])];
  for (const [at, source] of order.entries()) {
    const last = at === order.length - 1;
    if (!last && !held[sources.indexOf(source)] && !await answers(source).catch(() => false)) continue;
    try {
      await load(source);
      return source;
    } catch (error) {
      if (last || troubleIn(String(error)) !== "download") throw error;
    }
  }
  throw new Error("no address to load the model from");
}
const CACHES = ["webllm/model", "webllm/config", "webllm/wasm"];
async function forget(store, address) {
  if (address === void 0) {
    await Promise.all(CACHES.map((name) => store.delete(name)));
    return;
  }
  for (const name of CACHES) {
    if (!await store.has(name)) continue;
    const cache = await store.open(name);
    const old = (await cache.keys()).filter(({ url }) => url.startsWith(address));
    await Promise.all(old.map((request) => cache.delete(request)));
  }
}
export {
  MODEL_ID,
  SOURCES,
  forget,
  loadFromFirst,
  troubleIn
};
