"use strict";

async function decide(vscode, text, options = {}) {
  const connection = await require("./review-jev").connection(vscode);
  if (!connection) return { web: false, status: "unavailable" };
  const state = { request: require("./context-protection").protect(String(text || "").slice(0, 4000)) };
  const questions = { web: { type: "noul", instructions: "Does this request require fresh public internet information to answer accurately? Answer yes for current facts, prices, weather, news, websites or an explicit request to search. Answer no for supplied context, local code, SAP data, general knowledge, historical explanation, or when the user asks not to use the internet." } };
  let audit;
  try {
    audit = require("./ai-accounting").begin(vscode, connection.provider || "typesafe-api", connection.model, "Web search intent with Jev",
      { ...require("./session-log").independentScope(), ...(options.turnId ? { relatedTurnId: options.turnId } : {}) });
    audit.decision({ provider: connection.provider || "typesafe-api", model: connection.model, state, questions });
    const result = await require("./jev").evaluate(connection.provider, connection.key, connection.model, state, questions, { ...audit.callbacks, signal: options.signal });
    audit.finish(result);
    const web = result.answers.web.noul >= 0.8;
    return { web, status: "decided", provider: connection.provider, model: connection.model, state, questions, result };
  } catch (error) {
    audit?.fail(error);
    if (options.signal?.aborted) throw error;
    return { web: false, status: "fallback", error: error.message };
  }
}

module.exports = { decide };
