/**
 * The model behind the "What if" demo, in a Web Worker so that the board keeps
 * moving while it writes. The page starts this file only when a visitor asks for
 * the model (src/whatif-model.ts), because it brings in the whole of WebLLM.
 *
 * WebLLM runs the model on the visitor's own graphics card through WebGPU, as the
 * QPU workbench does. It fetches the model from the owner's own GitHub Pages site, or
 * from Hugging Face when that fails (src/whatif-host.ts), and its compiled code from
 * GitHub, and keeps all of it in the browser's cache. What is asked and answered goes
 * nowhere but between this worker and the page.
 */
import { MLCEngine, hasModelInCache, modelLibURLPrefix, modelVersion } from "@mlc-ai/web-llm";
import type { AppConfig } from "@mlc-ai/web-llm";
import { MODEL_ID, SETTINGS, SOURCES, forget, loadFromFirst } from "./whatif-host.js";
import type { FromWorker, ToWorker } from "./whatif-model.js";

const scope = self as unknown as { postMessage: (message: FromWorker) => void; onmessage: ((event: MessageEvent<ToWorker>) => void) | null };
/** The model's settings, once for each address it can come from. Its compiled code has to match the installed WebLLM. */
const appConfig: AppConfig = {
  model_list: SOURCES.map(({ id, address }) => ({
    ...SETTINGS, model_id: id, model: address,
    model_lib: `${modelLibURLPrefix}${modelVersion}/${MODEL_ID.replace("-MLC", "_cs256-webgpu.wasm")}`,
  })),
};
const engine = new MLCEngine({ appConfig });

async function answer(message: ToWorker): Promise<string> {
  if (message.kind === "load") {
    engine.setInitProgressCallback(({ progress }) => scope.postMessage({ id: message.id, progress }));
    const from = await loadFromFirst(SOURCES, {
      holds: ({ id }) => hasModelInCache(id, appConfig),
      answers: async ({ address }) => (await fetch(`${address}mlc-chat-config.json`, { cache: "no-store", signal: AbortSignal.timeout(10_000) })).ok,
      load: ({ id }) => engine.reload(id),
    });
    // Whatever half a download left behind at the other address is only in the way now.
    for (const { id, address } of SOURCES) if (id !== from.id) await forget(caches, address).catch(() => {});
    return "";
  }
  if (message.kind === "remove") {
    await engine.unload();
    await forget(caches);
    return "";
  }
  const { system, user, most } = message.prompt;
  const chunks = await engine.chat.completions.create({
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    // Lines have to be copied exactly, so little is left to chance.
    temperature: 0.1, max_tokens: most, stream: true,
  });
  let text = "";
  for await (const chunk of chunks) {
    text += chunk.choices[0]?.delta.content ?? "";
    scope.postMessage({ id: message.id, progress: text.length });
  }
  return text;
}

scope.onmessage = ({ data }) => {
  answer(data).then(
    (text) => scope.postMessage({ id: data.id, text }),
    (error: unknown) => scope.postMessage({ id: data.id, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }),
  );
};
