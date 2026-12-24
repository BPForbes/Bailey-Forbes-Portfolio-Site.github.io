/**
 * Where the "What if" demo's model comes from: a GitHub Pages site of the owner's that
 * holds only its files, and Hugging Face, which released them, when that site does not
 * answer. Used by the worker that runs the model (src/whatif-worker.ts).
 */

export interface Source {
  /** What the worker calls the model from this address. */
  readonly id: string;
  /** The folder of its files. WebLLM would add `resolve/main/`, Hugging Face's own layout, by itself. */
  readonly address: string;
}

/** WebLLM's name for the model. The 32-bit kind also runs on graphics cards without 16-bit numbers. */
export const MODEL_ID = "LFM3-1.7B-q4f32_1-MLC";
/** The version of its files that BPForbes/WebLLM-Host publishes. */
const REVISION = "e7f24c15eb24d2c21418067a39f87961f05fd992";

/** In the order they are tried. Both hold the same files. */
export const SOURCES: readonly Source[] = [
  { id: `${MODEL_ID}-pages`, address: "https://bpforbes.github.io/WebLLM-Host/resolve/main/" },
  { id: MODEL_ID, address: `https://huggingface.co/mlc-ai/${MODEL_ID}/resolve/${REVISION}/` },
];

/**
 * What WebLLM needs to run the model. WebLLM 0.2.89 does not list it yet, so this is the
 * entry from its main branch, read 24 Dec 2026, with one change: `role_empty_sep` starts each
 * answer after an empty thought, as the model's own template does when thinking is off.
 * The short answers this page asks for have no room for a thought.
 */
export const SETTINGS = {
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
      stop_token_ids: [124900],
    },
  },
};

export type Trouble = "room" | "graphics" | "download" | "other";

/** What kind of failure the browser's or WebLLM's words describe. */
export function troubleIn(said: string): Trouble {
  if (/quota|storage is full/i.test(said)) return "room";
  if (/device ?lost|out ?of ?memory|OOM|maxBufferSize|maxStorageBufferBindingSize/i.test(said)) return "graphics";
  if (/fetch|network|load failed|did not load|cache/i.test(said)) return "download";
  return "other";
}

export interface Ways {
  /** Whether this browser already holds the whole model from there. */
  readonly holds: (source: Source) => Promise<boolean>;
  /** Whether the address gives out the model right now. */
  readonly answers: (source: Source) => Promise<boolean>;
  readonly load: (source: Source) => Promise<void>;
}

/**
 * Load the model from the first address that works, and say which. A copy this browser
 * already holds comes first, so a visitor who comes back downloads nothing. Only a failed
 * download moves on to the next address: a full disk or a small graphics card would fail there too.
 */
export async function loadFromFirst(sources: readonly Source[], { holds, answers, load }: Ways): Promise<Source> {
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

/** The names WebLLM keeps its files under in the browser's cache. */
const CACHES = ["webllm/model", "webllm/config", "webllm/wasm"] as const;

/**
 * Take every file of the model out of this site's cache, or only those from one address.
 * WebLLM's own removal first downloads the list of an address it has not cached, so it
 * fails, and deletes nothing, when that address is down.
 */
export async function forget(store: CacheStorage, address?: string): Promise<void> {
  if (address === undefined) {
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
