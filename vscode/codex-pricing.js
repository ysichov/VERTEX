"use strict";
// OpenAI list prices for the models Codex runs, USD / million tokens, verified 2026-12-01 against
// https://developers.openai.com/api/docs/pricing (Standard tier).
// A Codex run is paid for by a subscription, not by these prices: the result is an estimate at API list
// price, never a bill, so it is reported as estimated_cost_usd. Kept separate from the transport, as the
// Claude table is, so old logs and Eclipse use the same calculation.
// Rates are [input, output, cached input]; a cache write costs 1.25 of the input rate (30-minute cache).
// OpenAI charges higher rates for a request above 272,000 input tokens. Codex reports one total for a turn of many
// requests, so its size says nothing about any of them: the short-context rates are used, and a turn that did hold
// such a request is under-estimated.
const CACHE_WRITE = 1.25;
const RATES = {
  "gpt-6.1-sol": [2, 10, 0.1],
  "gpt-6.1-terra": [1, 5, 0.05],
  "gpt-6-luna": [0.1, 0.5, 0.01],
  // GPT-5.6 Sol carries a promotional price whose stated end date, 2026-11-30, has passed; the pricing page
  // still lists these rates and names no successor, so they are used until the page states another.
  "gpt-5.6-sol": [4, 20, 0.4],
  "gpt-5.6-terra": [2, 12, 0.2],
  "gpt-5.6-luna": [0.2, 1.2, 0.02]
};
/** Codex usage priced at list, or the usage untouched when the model or the numbers are not known. */
function priceUsage(model, usage) {
  if (!usage || typeof usage.cost_usd === "number" || typeof usage.estimated_cost_usd === "number") return usage;
  const rate = RATES[String(model || "").toLowerCase()];
  if (!rate) return usage;
  // Codex's own total includes the cached and written parts. The usage VERTEX logs with an answer keeps them apart.
  const apart = usage.cached_input_tokens == null && (usage.cache_read_input_tokens != null || usage.cache_creation_input_tokens != null);
  const cached = (apart ? usage.cache_read_input_tokens : usage.cached_input_tokens) || 0, output = usage.output_tokens;
  const reported = (apart ? usage.cache_creation_input_tokens : usage.cache_write_input_tokens) || 0;
  const total = apart ? usage.input_tokens + cached + reported : usage.input_tokens;
  if ([total, cached, reported, output].some(value => !Number.isFinite(value) || value < 0) || cached > total) return usage;
  // A token has one rate, though the reported read and written counts can overlap. Reasoning is inside the output total.
  const written = Math.min(reported, total - cached);
  const cost = ((total - cached - written) * rate[0] + written * rate[0] * CACHE_WRITE + output * rate[1] + cached * rate[2]) / 1e6;
  return { ...usage, estimated_cost_usd: Number(cost.toPrecision(15)), cost_source: "openai_list_price", pricing_date: "2026-12-01" };
}
module.exports = { priceUsage };
