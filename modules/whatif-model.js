import { plainText } from "./whatif-project.js";
const MODELS = [
  { id: "small", f16: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC", f32: "Qwen2.5-Coder-1.5B-Instruct-q4f32_1-MLC", label: "Smaller: Qwen2.5-Coder 1.5B", download: 0.9, memory: 2, files: 1 },
  { id: "large", f16: "Qwen2.5-Coder-7B-Instruct-q4f16_1-MLC", f32: "Qwen2.5-Coder-7B-Instruct-q4f32_1-MLC", label: "Better at code: Qwen2.5-Coder 7B", download: 4.3, memory: 6, files: 3 }
];
async function graphics(nav = navigator) {
  try {
    const adapter = await nav.gpu?.requestAdapter();
    return adapter ? adapter.features.has("shader-f16") ? "f16" : "f32" : void 0;
  } catch {
    return void 0;
  }
}
async function room() {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota === void 0 ? void 0 : (quota - (usage ?? 0)) / 1e9;
  } catch {
    return void 0;
  }
}
function whyFailed(error, host = globalThis.location?.hostname ?? "") {
  const said = plainText(error instanceof Error ? error.message : String(error), 160);
  return `${reason(String(error), host)}${said === "" ? "" : ` (The browser said: ${said})`}`;
}
function reason(said, host) {
  if (/quota|storage is full/i.test(said)) return "This browser has no room left for the model. Free some space, or pick the smaller one.";
  if (/device ?lost|out ?of ?memory|OOM|maxBufferSize|maxStorageBufferBindingSize/i.test(said)) return "This computer\u2019s graphics memory is too small for that model. Close other tabs, or pick the smaller one.";
  if (/fetch/i.test(said) && host.endsWith(".workers.dev")) return "Hugging Face, which hosts the model, turns away preview addresses like this one, so the model can\u2019t be downloaded here.";
  if (/fetch|network|load failed|did not load|cache/i.test(said)) return "The download did not finish. Check your connection and try again. What already came is kept.";
  return "The model stopped. Try again.";
}
class Stopped extends Error {
}
function createModel(spawn = () => new Worker("/js/whatif-worker.js", { type: "module" })) {
  let worker;
  let last = 0;
  const waiting = /* @__PURE__ */ new Map();
  const end = (error) => {
    worker?.terminate();
    worker = void 0;
    for (const each of waiting.values()) each.reject(error);
    waiting.clear();
  };
  const running = () => {
    if (worker) return worker;
    const made = spawn();
    made.onmessage = ({ data }) => {
      const each = waiting.get(data.id);
      if (!each) return;
      if ("progress" in data) return each.progress(data.progress);
      waiting.delete(data.id);
      if ("error" in data) each.reject(new Error(data.error));
      else each.resolve(data.text);
    };
    made.onerror = (event) => end(new Error(event.message || "the model\u2019s script did not load"));
    return worker = made;
  };
  const send = (message, progress = () => {
  }) => new Promise((resolve, reject) => {
    const id = ++last;
    waiting.set(id, { resolve, reject, progress });
    running().postMessage(message(id));
  });
  return {
    load: async (model, onProgress) => {
      await send((id) => ({ id, kind: "load", model }), onProgress);
    },
    ask: (prompt, onLength) => send((id) => ({ id, kind: "ask", prompt }), onLength),
    remove: async () => {
      await send((id) => ({ id, kind: "remove", models: MODELS.flatMap(({ f16, f32 }) => [f16, f32]) }));
      end(new Stopped());
    },
    stop: () => end(new Stopped())
  };
}
export {
  MODELS,
  Stopped,
  createModel,
  graphics,
  room,
  whyFailed
};
