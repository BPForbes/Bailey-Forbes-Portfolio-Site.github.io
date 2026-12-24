/**
 * The page's side of the "What if" demo's model: which models there are, whether
 * this browser can run one, and a small interface to the worker that does
 * (src/whatif-worker.ts). The model runs on the visitor's own computer, so there
 * is no account, no key and no cost to anyone, and nothing they load leaves it.
 */
import { plainText } from "./whatif-project.js";
import type { Prompt } from "./whatif-team.js";

export interface BrowserModel {
  readonly id: "small" | "large";
  /** WebLLM's names for it, with 16-bit numbers and, for cards without them, 32-bit ones. */
  readonly f16: string;
  readonly f32: string;
  readonly label: string;
  /** Gigabytes to fetch, and of graphics memory to run. */
  readonly download: number;
  readonly memory: number;
  /** How many files one request may change. Each is its own question to the model. */
  readonly files: number;
}

/**
 * Both are Apache-2.0 (the 3B between them is not: its licence is for research).
 * Memory is WebLLM 0.2.89's own figure for the 32-bit kind, and the download is the
 * size of the model's files on Hugging Face, read 24 Dec 2026.
 */
export const MODELS: readonly BrowserModel[] = [
  { id: "small", f16: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC", f32: "Qwen2.5-Coder-1.5B-Instruct-q4f32_1-MLC", label: "Smaller: Qwen2.5-Coder 1.5B", download: 0.9, memory: 2, files: 1 },
  { id: "large", f16: "Qwen2.5-Coder-7B-Instruct-q4f16_1-MLC", f32: "Qwen2.5-Coder-7B-Instruct-q4f32_1-MLC", label: "Better at code: Qwen2.5-Coder 7B", download: 4.3, memory: 6, files: 3 },
];

export type ToWorker =
  | { readonly id: number; readonly kind: "load"; readonly model: string }
  | { readonly id: number; readonly kind: "ask"; readonly prompt: Prompt }
  | { readonly id: number; readonly kind: "remove"; readonly models: readonly string[] };
export type FromWorker = { readonly id: number } & ({ readonly progress: number } | { readonly text: string } | { readonly error: string });

/** WebGPU as far as this page needs it; TypeScript's DOM library does not have it yet. */
interface Gpu {
  requestAdapter: () => Promise<{ readonly features: { has: (name: string) => boolean } } | null>;
}

/** Whether a model can start here, and with which kind of number. */
export async function graphics(nav: { readonly gpu?: Gpu } = navigator as unknown as { gpu?: Gpu }): Promise<"f16" | "f32" | undefined> {
  try {
    const adapter = await nav.gpu?.requestAdapter();
    return adapter ? (adapter.features.has("shader-f16") ? "f16" : "f32") : undefined;
  } catch {
    return undefined;
  }
}

/** Gigabytes this browser still lets the page keep, when it says. */
export async function room(): Promise<number | undefined> {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota === undefined ? undefined : (quota - (usage ?? 0)) / 1e9;
  } catch {
    return undefined;
  }
}

/** Why the model stopped, in words for the visitor, with the browser's own words after them for whoever has to find the cause. */
export function whyFailed(error: unknown, host = globalThis.location?.hostname ?? ""): string {
  const said = plainText(error instanceof Error ? error.message : String(error), 160);
  return `${reason(String(error), host)}${said === "" ? "" : ` (The browser said: ${said})`}`;
}

function reason(said: string, host: string): string {
  if (/quota|storage is full/i.test(said)) return "This browser has no room left for the model. Free some space, or pick the smaller one.";
  if (/device ?lost|out ?of ?memory|OOM|maxBufferSize|maxStorageBufferBindingSize/i.test(said)) return "This computer’s graphics memory is too small for that model. Close other tabs, or pick the smaller one.";
  // The branch previews are on workers.dev, whose pages Hugging Face does not serve model files to.
  if (/fetch/i.test(said) && host.endsWith(".workers.dev")) return "Hugging Face, which hosts the model, turns away preview addresses like this one, so the model can’t be downloaded here.";
  if (/fetch|network|load failed|did not load|cache/i.test(said)) return "The download did not finish. Check your connection and try again. What already came is kept.";
  return "The model stopped. Try again.";
}

export class Stopped extends Error {}

export interface Model {
  load: (model: string, onProgress: (share: number) => void) => Promise<void>;
  ask: (prompt: Prompt, onLength?: (characters: number) => void) => Promise<string>;
  /** Take every download out of the browser's cache. */
  remove: () => Promise<void>;
  /** End whatever it is doing and give the graphics memory back. */
  stop: () => void;
}

interface WorkerLike {
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage: (message: ToWorker) => void;
  terminate: () => void;
}
interface Waiting {
  readonly resolve: (text: string) => void;
  readonly reject: (error: Error) => void;
  readonly progress: (value: number) => void;
}

export function createModel(spawn: () => WorkerLike = () => new Worker("/js/whatif-worker.js", { type: "module" })): Model {
  let worker: WorkerLike | undefined;
  let last = 0;
  const waiting = new Map<number, Waiting>();

  const end = (error: Error): void => {
    worker?.terminate();
    worker = undefined;
    for (const each of waiting.values()) each.reject(error);
    waiting.clear();
  };

  const running = (): WorkerLike => {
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
    made.onerror = (event) => end(new Error(event.message || "the model’s script did not load"));
    return worker = made;
  };

  const send = (message: (id: number) => ToWorker, progress: (value: number) => void = () => {}): Promise<string> =>
    new Promise((resolve, reject) => {
      const id = ++last;
      waiting.set(id, { resolve, reject, progress });
      running().postMessage(message(id));
    });

  return {
    load: async (model, onProgress) => { await send((id) => ({ id, kind: "load", model }), onProgress); },
    ask: (prompt, onLength) => send((id) => ({ id, kind: "ask", prompt }), onLength),
    remove: async () => {
      await send((id) => ({ id, kind: "remove", models: MODELS.flatMap(({ f16, f32 }) => [f16, f32]) }));
      end(new Stopped());
    },
    stop: () => end(new Stopped()),
  };
}
