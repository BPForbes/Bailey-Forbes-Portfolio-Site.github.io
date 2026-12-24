/**
 * portfolio-demo: the model behind the "What if" demo on the DevOps team page.
 *
 *   POST /api/demo/run   a project snapshot + Turnstile token in, a sprint plan out
 *
 * The browser reads the visitor's project (src/whatif-source.ts), so this Worker
 * fetches no address it is given. It cleans the snapshot again with the page's own
 * rules, checks for a human, reserves the run in the day's budget, asks the model
 * once, and answers only with a plan the goal board allows. Nothing a visitor sends
 * is stored or logged: the budget holds a date and two numbers.
 *
 * The budget (budget.mjs) keeps the demo inside Cloudflare's free daily Workers AI
 * allowance. It fails closed: when it cannot answer, no model is asked.
 */
import { checkPlan, parsePlan } from '../modules/whatif-sprint.js';
import { parseSnapshot } from '../modules/whatif-project.js';
import { release, reserve } from './budget.mjs';
import { workersAi } from './model.mjs';
import { buildPrompt, readPlan } from './prompt.mjs';

export { DemoBudget } from './budget.mjs';

const origins = new Set(['https://bailey-forbes.com', 'https://www.bailey-forbes.com']);
const hostnames = new Set(['bailey-forbes.com', 'www.bailey-forbes.com']);
/** The page's widget renders with this action (src/whatif-api.ts), so an email form's token starts no run. */
const TURNSTILE_ACTION = 'what-if';
const MAX_BODY = 48 * 1024;
const MODEL_TIMEOUT_MS = 50_000;

const isReady = (env) => Boolean(env.AI && env.DEMO_BUDGET && env.DEMO_RATE_LIMITER && env.TURNSTILE_SECRET);

async function readBounded(request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_BODY) {
      await reader.cancel();
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function isHuman(token, ip, env) {
  if (typeof token !== 'string' || token === '' || token.length > 2048) return false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(10_000),
    });
    const result = await response.json();
    return response.ok && result.success === true && hostnames.has(result.hostname) && result.action === TURNSTILE_ACTION;
  } catch {
    return false;
  }
}

/** Ask once, never twice: a second try would spend a second reservation's worth. */
async function askModel(model, prompt) {
  let timer;
  try {
    return await Promise.race([
      model.ask(prompt),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), MODEL_TIMEOUT_MS); }),
    ]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** `chooseModel` is where the tests put a stand-in, and where another model would go. */
export function createHandler(chooseModel) {
  return async function handle(request, env) {
    const origin = request.headers.get('Origin');
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
      ...(origins.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    const refuse = (status, reason) => reply(status, { reason });

    if (new URL(request.url).pathname !== '/api/demo/run') return refuse(404, 'not-found');
    if (!origins.has(origin)) return refuse(403, 'origin');
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' },
      });
    }
    if (request.method !== 'POST') return refuse(405, 'method');
    if (!isReady(env)) return refuse(503, 'not-ready');
    if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) return refuse(415, 'type');

    const ip = request.headers.get('CF-Connecting-IP') ?? '';
    const { success } = await env.DEMO_RATE_LIMITER.limit({ key: ip || 'unknown' });
    if (!success) return refuse(429, 'slow-down');

    const text = await readBounded(request);
    if (text === undefined) return refuse(413, 'too-big');
    let body;
    try { body = JSON.parse(text); } catch { return refuse(400, 'body'); }
    const snapshot = parseSnapshot(body?.snapshot);
    if (!snapshot) return refuse(400, 'body');
    if (!(await isHuman(body.token, ip, env))) return refuse(403, 'check');

    const model = chooseModel(env);
    const prompt = buildPrompt(snapshot);
    const booking = await reserve(env, model.worstCase(prompt));
    if (!booking.ok) return refuse(booking.reason === 'used-up' ? 429 : 503, booking.reason);

    const answer = await askModel(model, prompt);
    // Without a count from the model the whole reservation stays spent.
    if (answer?.neurons !== undefined) await release(env, booking, answer.neurons);
    const plan = parsePlan(readPlan(answer?.text));
    if (!plan || !checkPlan(plan)) return refuse(502, 'failed');
    return reply(200, { plan });
  };
}

export default { fetch: createHandler(workersAi) };
