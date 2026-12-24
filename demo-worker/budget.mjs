/**
 * The day's budget, in Neurons (Workers AI's unit), held in one Durable Object so
 * every visitor draws on the same count.
 *
 * A run reserves the most it could cost before the model is asked and gives back
 * what it did not use, so runs that overlap cannot pass the cap together. The
 * allowance it guards starts again at 00:00 UTC, and so does this.
 *
 * All that is stored is `{ day, neurons, runs }`.
 */

/** What Cloudflare gives every account each day, free. */
export const FREE_NEURONS = 10_000;
/** Whatever the configuration says, the demo never takes more than this share of it. */
const HARD_CAP = 8_000;
const KEY = 'today';

export function dailyCap(value) {
  const cap = Number(value);
  return Number.isFinite(cap) && cap > 0 ? Math.min(cap, HARD_CAP) : 0;
}

const isAmount = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export class DemoBudget {
  constructor(ctx, env, now = () => new Date()) {
    this.kv = ctx.storage.kv;
    this.cap = dailyCap(env.DAILY_NEURONS);
    this.now = now;
  }

  // Reading and writing are synchronous here, so no other run can come between them.
  today() {
    const day = this.now().toISOString().slice(0, 10);
    const stored = this.kv.get(KEY);
    return stored?.day === day ? stored : { day, neurons: 0, runs: 0 };
  }

  reserve(most) {
    const today = this.today();
    if (!isAmount(most) || most === 0 || today.neurons + most > this.cap) return { ok: false, reason: 'used-up' };
    this.kv.put(KEY, { day: today.day, neurons: today.neurons + most, runs: today.runs + 1 });
    return { ok: true, day: today.day, most };
  }

  release({ day, most }, used) {
    if (!isAmount(most) || !isAmount(used)) return;
    const today = this.today();
    // A run that crossed midnight may have been counted against the new day.
    const neurons = today.day === day ? today.neurons - most + used : today.neurons + used;
    this.kv.put(KEY, { ...today, neurons: Math.max(0, neurons) });
  }

  async fetch(request) {
    const { most, booking, used } = await request.json();
    if (new URL(request.url).pathname === '/reserve') return Response.json(this.reserve(most));
    this.release(booking, used);
    return Response.json({ ok: true });
  }
}

const call = (env, path, body) => env.DEMO_BUDGET
  .get(env.DEMO_BUDGET.idFromName('budget'))
  .fetch(`https://budget${path}`, { method: 'POST', body: JSON.stringify(body) });

/** Book a run. A budget that does not answer books nothing. */
export async function reserve(env, most) {
  try {
    const response = await call(env, '/reserve', { most });
    const booking = await response.json();
    return response.ok && booking.ok === true ? booking : { ok: false, reason: booking.reason === 'used-up' ? 'used-up' : 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Give back what a run did not use. When this fails, the run just counts at its most. */
export async function release(env, booking, used) {
  try { await call(env, '/release', { booking, used }); } catch { /* counted at its most */ }
}
