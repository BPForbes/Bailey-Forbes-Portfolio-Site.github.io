import { checkPlan, parsePlan } from "./whatif-sprint.js";
const WHATIF_API = "";
const WHATIF_ACTION = "what-if";
const REASONS = { "used-up": "used-up", check: "check", "slow-down": "slow-down" };
async function runWithModel(snapshot, token, api = WHATIF_API) {
  try {
    const response = await fetch(`${api}/api/demo/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, snapshot }),
      signal: AbortSignal.timeout(75e3)
    });
    const body = await response.json();
    if (!response.ok) return { why: (typeof body.reason === "string" ? REASONS[body.reason] : void 0) ?? "failed" };
    const plan = parsePlan(body.plan);
    const checked = plan && checkPlan(plan);
    return checked ? { plan: checked } : { why: "failed" };
  } catch {
    return { why: "failed" };
  }
}
export {
  WHATIF_ACTION,
  WHATIF_API,
  runWithModel
};
