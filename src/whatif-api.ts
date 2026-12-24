/**
 * The page's one call to the demo Worker (demo-worker/): a snapshot and a human
 * check in, a plan out. While WHATIF_API is empty no model is connected, nothing
 * leaves the browser, and every sprint is the scripted one.
 */
import type { Snapshot } from "./whatif-project.js";
import { checkPlan, parsePlan, type CheckedPlan } from "./whatif-sprint.js";

/** Origin of the demo Worker, e.g. https://portfolio-demo.<account>.workers.dev. Empty: scripted sprints only. */
export const WHATIF_API: string = "";

/** The human check's action, so a token for the email forms cannot start a run. */
export const WHATIF_ACTION = "what-if";

/** Why there is no plan: the day's free runs are gone, the visitor should wait or retry, or it just failed. */
export type NoPlan = "used-up" | "check" | "slow-down" | "failed";
export type ModelRun = { readonly plan: CheckedPlan } | { readonly why: NoPlan };

const REASONS: Readonly<Record<string, NoPlan>> = { "used-up": "used-up", check: "check", "slow-down": "slow-down" };

export async function runWithModel(snapshot: Snapshot, token: string, api: string = WHATIF_API): Promise<ModelRun> {
  try {
    const response = await fetch(`${api}/api/demo/run`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, snapshot }),
      signal: AbortSignal.timeout(75_000),
    });
    const body = (await response.json()) as { plan?: unknown; reason?: unknown };
    if (!response.ok) return { why: (typeof body.reason === "string" ? REASONS[body.reason] : undefined) ?? "failed" };
    // The Worker checked it; the page plays only what its own board allows too.
    const plan = parsePlan(body.plan);
    const checked = plan && checkPlan(plan);
    return checked ? { plan: checked } : { why: "failed" };
  } catch {
    return { why: "failed" };
  }
}
