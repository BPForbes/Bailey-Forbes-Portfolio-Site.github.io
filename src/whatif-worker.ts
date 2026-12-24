/**
 * The model behind the "What if" demo, in a Web Worker so that the board keeps
 * moving while it writes. The page starts this file only when a visitor asks for
 * the model (src/whatif-model.ts), because it brings in the whole of WebLLM.
 *
 * WebLLM runs the model on the visitor's own graphics card through WebGPU, as the
 * QPU workbench does. It fetches the model from Hugging Face and its compiled code
 * from GitHub, and keeps both in the browser's cache. What is asked and answered
 * goes nowhere but between this worker and the page.
 */
import { MLCEngine, deleteModelAllInfoInCache } from "@mlc-ai/web-llm";
import type { FromWorker, ToWorker } from "./whatif-model.js";

const scope = self as unknown as { postMessage: (message: FromWorker) => void; onmessage: ((event: MessageEvent<ToWorker>) => void) | null };
const engine = new MLCEngine();

async function answer(message: ToWorker): Promise<string> {
  if (message.kind === "load") {
    engine.setInitProgressCallback(({ progress }) => scope.postMessage({ id: message.id, progress }));
    await engine.reload(message.model);
    return "";
  }
  if (message.kind === "remove") {
    await engine.unload();
    for (const model of message.models) await deleteModelAllInfoInCache(model);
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
