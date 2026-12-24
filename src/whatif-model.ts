/**
 * The page's side of the "What if" demo's model: what it is, whether
 * this browser can run one, and a small interface to the worker that does
 * (src/whatif-worker.ts). The model runs on the visitor's own computer, so there
 * is no account, no key and no cost to anyone, and nothing they load leaves it.
 */
import { troubleIn } from "./whatif-host.js";
import { plainText } from "./whatif-project.js";
import type { Prompt } from "./whatif-team.js";

/**
 * The one model on offer (src/whatif-host.ts). It is under the LFM Open License v1.0. Memory is
 * WebLLM's own figure, and the download is the size of its files on Hugging Face, read 24 Dec 2026.
 */
export const MODEL = {
  label: "LFM3 1.7B",
  /** Gigabytes to fetch, and of graphics memory to run. */
  download: 1,
  memory: 2.6,
  /** How many files one request may change. Each is its own question to the model. */
  files: 1,
} as const;

export type ToWorker =
  | { readonly id: number; readonly kind: "load" }
  | { readonly id: number; readonly kind: "ask"; readonly prompt: Prompt }
  | { readonly id: number; readonly kind: "remove" };
export type FromWorker = { readonly id: number } & ({ readonly progress: number } | { readonly text: string } | { readonly error: string });

/** WebGPU as far as this page needs it; TypeScript's DOM library does not have it yet. */
interface Gpu {
  requestAdapter: () => Promise<object | null>;
}

/** Whether a model can start here. */
export async function graphics(nav: { readonly gpu?: Gpu } = navigator as unknown as { gpu?: Gpu }): Promise<boolean> {
  try {
    return Boolean(await nav.gpu?.requestAdapter());
  } catch {
    return false;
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
  switch (troubleIn(said)) {
    case "room": return "This browser has no room left for the model. Free some space and try again.";
    case "graphics": return "This computer’s graphics memory is too small for the model. Close other tabs and try again.";
    case "download":
      // The branch previews are on workers.dev, whose pages Hugging Face does not serve model files to.
      return host.endsWith(".workers.dev") && /fetch/i.test(said)
        ? "The model’s own site did not answer, and Hugging Face, which is asked next, turns away preview addresses like this one."
        : "The download did not finish. Check your connection and try again. What already came is kept.";
    default: return "The model stopped. Try again.";
  }
}

export class Stopped extends Error {}

export interface Model {
  load: (onProgress: (share: number) => void) => Promise<void>;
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
    load: async (onProgress) => { await send((id) => ({ id, kind: "load" }), onProgress); },
    ask: (prompt, onLength) => send((id) => ({ id, kind: "ask", prompt }), onLength),
    remove: async () => {
      await send((id) => ({ id, kind: "remove" }));
      end(new Stopped());
    },
    stop: () => end(new Stopped()),
  };
}
