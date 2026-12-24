const MODEL_ID = "LFM3-1.7B-q4f32_1-MLC";
const REVISION = "e7f24c15eb24d2c21418067a39f87961f05fd992";
const SOURCES = [
  { id: `${MODEL_ID}-pages`, address: "https://bpforbes.github.io/WebLLM-Host/resolve/main/" },
  { id: MODEL_ID, address: `https://huggingface.co/mlc-ai/${MODEL_ID}/resolve/${REVISION}/` }
];
const SETTINGS = {
  vram_required_MB: 2560,
  low_resource_required: false,
  overrides: {
    context_window_size: 4096,
    // WebLLM replaces the whole template, so the rest repeats the model's mlc-chat-config.json.
    conv_template: {
      system_template: "<|im_start|>system\n{system_message}<|im_end|>\n",
      system_message: "",
      system_prefix_token_ids: [124894],
      add_role_after_system_message: true,
      roles: { user: "<|im_start|>user", assistant: "<|im_start|>assistant", tool: "" },
      role_templates: { user: "{user_message}", assistant: "{assistant_message}", tool: "{tool_message}" },
      role_content_sep: "\n",
      role_empty_sep: "\n<think></think>",
      seps: ["<|im_end|>\n"],
      stop_str: ["<|im_end|>"],
      stop_token_ids: [124900]
    }
  }
};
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
  SETTINGS,
  SOURCES,
  forget,
  loadFromFirst,
  troubleIn
};
