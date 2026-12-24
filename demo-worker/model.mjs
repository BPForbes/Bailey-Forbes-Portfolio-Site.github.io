/**
 * The model, behind a small interface so it can be swapped:
 *
 *   worstCase(prompt)  the most Neurons one ask can cost
 *   ask(prompt)        { text, neurons }; `neurons` is undefined when the model gave no count
 *
 * `prompt` is `{ system, user, schema }` from prompt.mjs.
 */

/** Neurons per token, from the model's price on developers.cloudflare.com/workers-ai/platform/pricing (read 24 Dec 2026). */
export const MODEL = {
  id: '@cf/google/gemma-4-26b-a4b-it',
  input: 9091 / 1_000_000,
  output: 27273 / 1_000_000,
};
export const MAX_OUTPUT_TOKENS = 2600;
/** Room for the chat template and the schema, which the prompt's own bytes do not show. */
const OVERHEAD_TOKENS = 2000;

const isCount = (value) => Number.isInteger(value) && value >= 0;

export function neuronsFor(usage) {
  const { prompt_tokens: input, completion_tokens: output } = usage ?? {};
  return isCount(input) && isCount(output) ? input * MODEL.input + output * MODEL.output : undefined;
}

/** No tokenizer makes more tokens than a text has bytes, so bytes are a safe upper bound. */
export function worstCase({ system, user }) {
  const bytes = new TextEncoder().encode(system + user).length;
  return (bytes + OVERHEAD_TOKENS) * MODEL.input + MAX_OUTPUT_TOKENS * MODEL.output;
}

/** The request both the Worker and the trial (trial.mjs) send. */
export const requestFor = ({ system, user, schema }) => ({
  messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  max_completion_tokens: MAX_OUTPUT_TOKENS,
  temperature: 0.4,
  chat_template_kwargs: { enable_thinking: false },
  response_format: { type: 'json_schema', json_schema: { name: 'sprint', strict: true, schema } },
});

export const readAnswer = (result) => ({
  text: result?.choices?.[0]?.message?.content,
  neurons: neuronsFor(result?.usage),
});

export const workersAi = (env) => ({
  worstCase,
  ask: async (prompt) => readAnswer(await env.AI.run(MODEL.id, requestFor(prompt))),
});
