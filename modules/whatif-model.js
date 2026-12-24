import { troubleIn } from "./whatif-host.js";
import { plainText } from "./whatif-project.js";
const MODEL = {
  label: "Qwen2.5-Coder 1.5B",
  /** Gigabytes to fetch, and of graphics memory to run. */
  download: 0.9,
  memory: 2,
  /** How many files one request may change. Each is its own question to the model. */
  files: 1
};
async function graphics(nav = navigator) {
  try {
    return Boolean(await nav.gpu?.requestAdapter());
  } catch {
    return false;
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
  switch (troubleIn(said)) {
    case "room":
      return "This browser has no room left for the model. Free some space and try again.";
    case "graphics":
      return "This computer\u2019s graphics memory is too small for the model. Close other tabs and try again.";
    case "download":
      return host.endsWith(".workers.dev") && /fetch/i.test(said) ? "The model\u2019s own site did not answer, and Hugging Face, which is asked next, turns away preview addresses like this one." : "The download did not finish. Check your connection and try again. What already came is kept.";
    default:
      return "The model stopped. Try again.";
  }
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
    load: async (onProgress) => {
      await send((id) => ({ id, kind: "load" }), onProgress);
    },
    ask: (prompt, onLength) => send((id) => ({ id, kind: "ask", prompt }), onLength),
    remove: async () => {
      await send((id) => ({ id, kind: "remove" }));
      end(new Stopped());
    },
    stop: () => end(new Stopped())
  };
}
export {
  MODEL,
  Stopped,
  createModel,
  graphics,
  room,
  whyFailed
};
