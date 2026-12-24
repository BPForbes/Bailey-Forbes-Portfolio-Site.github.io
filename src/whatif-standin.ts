/** TEMPORARY, for one preview: stand-in answers and a made-up folder, to look at the page with. */
import type { FromWorker, ToWorker } from "./whatif-model.js";
export const standing = new URLSearchParams(location.search).get("stand-in");
export const standIn = () => {
  const worker = {
    onmessage: null as ((event: MessageEvent<FromWorker>) => void) | null, onerror: null, ended: false,
    terminate() { this.ended = true; },
    postMessage(message: ToWorker) {
      const give = (data: FromWorker, after: number) => setTimeout(() => { if (!this.ended) this.onmessage?.({ data } as MessageEvent<FromWorker>); }, after);
      const { id } = message;
      if (message.kind === "load") { for (let n = 1; n <= 20; n += 1) give({ id, progress: n / 20 }, n * 200); return void give({ id, text: "" }, 4200); }
      if (message.kind === "remove") return void give({ id, text: "" }, 300);
      const { system, user } = message.prompt;
      if (system.includes("Orchestrator")) return void give({ id, text: "GOAL: Clearer password error\nDONE: A wrong password says what to try next." }, 1500);
      if (system.includes("reviewer")) return void give({ id, text: "Does any caller compare this text with the old message?" }, 5000);
      const code = /```\w*\n([\s\S]*?)\n```/.exec(user)?.[1] ?? "";
      if (/same/.test(user.split("Change wanted:")[1] ?? "")) return void give({ id, text: `\`\`\`\n${code}\n\`\`\`` }, 3000);
      const lines = code.split("\n");
      const at = Math.max(0, lines.findIndex((line) => /incorrect password|console|print/.test(line)));
      const pad = /^\s*/.exec(lines[at] ?? "")?.[0] ?? "";
      lines.splice(at, 1, `${pad}// <b>stand-in</b> <img src=x onerror=alert(1)>`, (lines[at] ?? "").replace("incorrect password", "that password is not right, so check caps lock and try again"));
      give({ id, text: `Here it is:\n\n\`\`\`rust\n${lines.join("\n")}\n\`\`\`` }, 9000);
    },
  };
  return worker;
};
export async function folder(drop: HTMLElement): Promise<void> {
  const root = await new Promise<FileSystemDirectoryEntry>((resolve, reject) => (window as unknown as { webkitRequestFileSystem: (t: number, s: number, ok: (fs: { root: FileSystemDirectoryEntry }) => void, no: (e: unknown) => void) => void }).webkitRequestFileSystem(0, 1e6, ({ root }) => resolve(root), reject));
  type Dir = { getDirectory: (n: string, o: object, ok: (d: Dir) => void, no: (e: unknown) => void) => void; getFile: (n: string, o: object, ok: (f: { createWriter: (ok: (w: { write: (b: Blob) => void; onwriteend: () => void }) => void) => void }) => void, no: (e: unknown) => void) => void };
  const dir = (at: Dir, name: string) => new Promise<Dir>((ok, no) => at.getDirectory(name, { create: true }, ok, no));
  const file = (at: Dir, name: string, text: string) => new Promise<void>((ok, no) => at.getFile(name, { create: true }, (f) => f.createWriter((w) => { w.onwriteend = () => ok(); w.write(new Blob([text])); }), no));
  const project = await dir(root as unknown as Dir, "my-folder");
  await file(project, "package.json", "{}"); await file(project, ".env", "KEY=secret");
  const src = await dir(project, "src");
  await file(src, "app.js", "export function save(name) {\n  console.log(name);\n}\n");
  for (let n = 0; n < 130; n += 1) await file(src, `part${n}.js`, "x\n");
  await file(await dir(await dir(project, "node_modules"), "x"), "index.js", "no");
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], items: [{ webkitGetAsEntry: () => project }] } });
  drop.dispatchEvent(event);
}
export async function probe(say: (text: string) => void): Promise<void> {
  const base = "https://huggingface.co/mlc-ai/Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC/resolve/main/";
  const out: string[] = [];
  const attempt = async (name: string, run: () => Promise<unknown>) => {
    try { out.push(`${name}: ${String(await run())}`); } catch (error) { out.push(`${name}: FAILED ${String(error)}`); }
    say(out.join(" | "));
  };
  const get = (url: string, init: RequestInit = {}) => async () => { const r = await fetch(url, init); const size = init.mode === "no-cors" ? r.type : (await r.arrayBuffer()).byteLength; return `${r.status} ${size} ${new URL(r.url || url).host}`; };
  await attempt("config", get(`${base}mlc-chat-config.json`));
  await attempt("config-nocors", get(`${base}mlc-chat-config.json`, { mode: "no-cors" }));
  await attempt("tokenizer", get(`${base}tokenizer.json`));
  await attempt("list", get(`${base}ndarray-cache.json`));
  await attempt("shard", get(`${base}params_shard_0.bin`, { headers: { Range: "bytes=0-99" } }));
  await attempt("wasm", get("https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen2-1.5B-Instruct-q4f16_1_cs1k-webgpu.wasm"));
  await attempt("cache.add", async () => { const c = await caches.open("probe"); await c.add(`${base}mlc-chat-config.json`); return "ok"; });
}
