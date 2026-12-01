"use strict";
// OpenAI list prices for the models Codex runs, USD / million tokens, verified 2026-12-01 against
// https://developers.openai.com/api/docs/pricing (Standard tier).
// A Codex run is paid for by a subscription, not by these prices: the result is an estimate at API list
// price, never a bill, so it is reported as estimated_cost_usd. Kept separate from the transport, as the
// Claude table is, so old logs and Eclipse use the same calculation.
// Rates are [input, output, cached input]; the second set applies above the short-context limit.
const SHORT_CONTEXT = 272000;
const RATES = {
  "gpt-6.1-sol": [[2, 10, 0.1], [4, 15, 0.2]],
  "gpt-6.1-terra": [[1, 5, 0.05], [2, 7.5, 0.1]],
  "gpt-6-luna": [[0.1, 0.5, 0.01], [0.2, 0.75, 0.02]],
  // GPT-5.6 Sol carries a promotional price whose stated end date, 2026-11-30, has passed; the pricing page
  // still lists these rates and names no successor, so they are used until the page states another.
  "gpt-5.6-sol": [[4, 20, 0.4], [8, 30, 0.8]],
  "gpt-5.6-terra": [[2, 12, 0.2], [4, 18, 0.4]],
  "gpt-5.6-luna": [[0.2, 1.2, 0.02], [0.4, 1.8, 0.04]]
};
/** Codex usage priced at list, or the usage untouched when the model or the numbers are not known. */
function priceUsage(model, usage) {
  if (!usage || typeof usage.cost_usd === "number" || typeof usage.estimated_cost_usd === "number") return usage;
  const rates = RATES[String(model || "").toLowerCase()];
  if (!rates) return usage;
  const total = usage.input_tokens, cached = usage.cached_input_tokens || 0, output = usage.output_tokens;
  if ([total, cached, output].some(value => !Number.isFinite(value) || value < 0) || cached > total) return usage;
  // The reported input total already includes the cached part; reasoning tokens are inside the output total.
  const rate = rates[total > SHORT_CONTEXT ? 1 : 0];
  const cost = ((total - cached) * rate[0] + output * rate[1] + cached * rate[2]) / 1e6;
  return { ...usage, estimated_cost_usd: Number(cost.toPrecision(15)), cost_source: "openai_list_price", pricing_date: "2026-12-01" };
}
module.exports = { priceUsage, SHORT_CONTEXT };
