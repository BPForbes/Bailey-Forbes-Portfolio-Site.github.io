import { MLCEngine, deleteModelAllInfoInCache } from "@mlc-ai/web-llm";
const scope = self;
const engine = new MLCEngine();
async function answer(message) {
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
