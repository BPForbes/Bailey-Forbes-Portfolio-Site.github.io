import { MLCEngine, hasModelInCache, modelLibURLPrefix, modelVersion } from "@mlc-ai/web-llm";
import { MODEL_ID, SETTINGS, SOURCES, forget, loadFromFirst } from "./whatif-host.js";
const scope = self;
const appConfig = {
  model_list: SOURCES.map(({ id, address }) => ({
    ...SETTINGS,
    model_id: id,
    model: address,
    model_lib: `${modelLibURLPrefix}${modelVersion}/${MODEL_ID.replace("-MLC", "_cs256-webgpu.wasm")}`
  }))
};
const engine = new MLCEngine({ appConfig });
async function answer(message) {
  if (message.kind === "load") {
    engine.setInitProgressCallback(({ progress }) => scope.postMessage({ id: message.id, progress }));
    const from = await loadFromFirst(SOURCES, {
      holds: ({ id }) => hasModelInCache(id, appConfig),
      answers: async ({ address }) => (await fetch(`${address}mlc-chat-config.json`, { cache: "no-store", signal: AbortSignal.timeout(1e4) })).ok,
      load: ({ id }) => engine.reload(id)
    });
    for (const { id, address } of SOURCES) if (id !== from.id) await forget(caches, address).catch(() => {
    });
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
    temperature: 0.1,
    max_tokens: most,
    stream: true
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
    (error) => scope.postMessage({ id: data.id, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) })
  );
};
