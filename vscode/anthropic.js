"use strict";

// Direct Anthropic Messages API. The key stays in VS Code SecretStorage; this
// module only receives it for the duration of one request.
const https = require("https");

/* The models this key can use, as GET /v1/models lists them - so a new model
   shows up without a new VERTEX. A haiku comes first: it is what a request
   uses when no model was chosen. */
function models(apiKey) {
  if (!apiKey) { return Promise.reject(new Error("No Anthropic API key is configured. Choose Anthropic API again and enter a key.")); }
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname: "api.anthropic.com", path: "/v1/models?limit=1000", method: "GET",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" } }, res => {
      let text = ""; res.setEncoding("utf8"); res.on("data", part => { text += part; });
      res.on("end", () => {
        let answer;
        try { answer = JSON.parse(text); } catch (_) { answer = null; }
        if (res.statusCode !== 200 || !answer || !Array.isArray(answer.data)) {
          reject(new Error("Anthropic API did not list its models (" + res.statusCode + "): "
            + (answer && answer.error && answer.error.message || text.substring(0, 500))));
          return;
        }
        const list = answer.data.map(m => ({ id: m.id, label: m.display_name || m.id }));
        if (!list.length) { reject(new Error("Anthropic API listed no models for this key.")); return; }
        const haiku = list.findIndex(m => /haiku/i.test(m.id));
        if (haiku > 0) { list.unshift(list.splice(haiku, 1)[0]); }
        resolve(list);
      });
    });
    req.on("error", reject);
    req.setTimeout(60000, () => req.destroy(new Error("Anthropic API did not list its models within a minute.")));
    req.end();
  });
}

function request(apiKey, body, maxBytes = 64000, signal, onApiRequest) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    // Enforce at the transport boundary, including history, schemas and tool
    // results. This is a byte ceiling, not an estimated token count.
    if (Buffer.byteLength(payload, "utf8") > maxBytes) {
      reject(new Error("VERTEX: request exceeds " + (maxBytes === 64000 ? "64 KB" : (maxBytes / 1024) + " KiB") + "; nothing was sent to Anthropic. Start a new conversation or narrow the context."));
      return;
    }
    try { onApiRequest?.({ provider: "anthropic-api", request: body, bytes: Buffer.byteLength(payload, "utf8"), characters: payload.length }); } catch (_) { /* Logging must not block the API call. */ }
    const req = https.request({ hostname: "api.anthropic.com", path: "/v1/messages", signal, method: "POST", headers: {
      "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json",
      "content-length": Buffer.byteLength(payload) } }, res => {
      let text = ""; res.setEncoding("utf8"); res.on("data", part => { text += part; });
      res.on("end", () => resolve({ status: res.statusCode, text }));
    });
    req.on("error", reject);
    req.setTimeout(180000, () => req.destroy(new Error("Anthropic API request timed out.")));
    req.end(payload);
  });
}

async function ask(options) {
  if (!options.apiKey) { throw new Error("No Anthropic API key is configured. Choose Anthropic API again and enter a key."); }
  // Read again each step: a toolset the model enabled adds tools to options.tools during the request.
  const toolsNow = () => options.structuredResult ? [{name:"submit_vertex_answer",description:"Return the required structured result directly.",input_schema:options.schema}] : options.textOnly ? [] : (options.tools || []).map(tool => ({ name: tool.name, description: tool.description,
    input_schema: tool.inputSchema })).concat([{ name: "submit_vertex_answer",
      description: "Submit the final VERTEX answer and navigation plan.", input_schema: options.schema }]);
  let apiTools = toolsNow();
  const content = options.images?.length ? [
    { type: "text", text: options.prompt },
    ...options.images.map(image => ({ type: "image", source: { type: "base64", media_type: image.media_type, data: image.data } }))
  ] : options.prompt;
  const messages = [{ role: "user", content }];
  const imageBytes = (options.images || []).reduce((sum, image) => sum + Buffer.byteLength(image.data || "", "utf8") + 256, 0);
  async function retryAnswer(plan){
    const feedback=await options.onBeforeAnswer?.(plan);
    if(!feedback)return false;
    messages.push({role:"assistant",content:plan.answer||""},{role:"user",content:feedback});return true;
  }
  // Every tool round sends the conversation again: cache it. A request without tools is sent once, and a cache write costs more than plain input.
  const cached = !options.structuredResult && !options.textOnly && (options.tools || []).length > 0;
  let usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  for (let round = 0; round < (options.maxRounds || 12); round += 1) {
    const userAddition = await options.onBeforeModelRequest?.();
    if (userAddition) messages.push({ role: "user", content: userAddition });
    apiTools = toolsNow();
    // The budget entered for this model in LLM Providers: wait rather than earn a rate limit.
    if (options.budget > 0 || options.callBudget > 0) {
      const budgets = require("./model-budget");
      const size = budgets.estimateTokens({ messages, tools: apiTools, system: options.instructions });
      const wait = budgets.waitFor("anthropic-api", options.model, size, options.budget, Date.now(), options.callBudget || 0);
      if (wait > 0) {
        options.onProgress?.({ status: "Model rate limit reached. Waiting "
          + Math.ceil(wait / 1000) + " s before the next request…" });
        await new Promise(resolve => setTimeout(resolve, wait));
        if (options.signal?.aborted) throw new Error("This request was stopped.");
      }
      budgets.record("anthropic-api", options.model, size);
    }
    const response = await request(options.apiKey, { model: options.model, max_tokens: options.maxOutputTokens || 16000,
      ...(cached ? { cache_control: { type: "ephemeral" } } : {}),
      system: options.instructions, messages, ...(options.structuredResult?{tool_choice:{type:"tool",name:"submit_vertex_answer"}}:{}), ...(apiTools.length ? {tools:apiTools} : {}) },
      // The limit is on the conversation and its context; the tool definitions come on top of it.
      (options.maxInputBytes || (options.localTools ? 2 * 1024 * 1024 : 128000)) + imageBytes + (apiTools.length ? Buffer.byteLength(JSON.stringify(apiTools), "utf8") : 0), options.signal, options.onApiRequest);
    let answer;
    try { answer = JSON.parse(response.text); } catch (_) { answer = null; }
    if (answer && options.onProviderResponse) options.onProviderResponse({
      provider: "anthropic-api", scope: "model_response", response: answer });
    if (response.status !== 200 || !answer) {
      throw new Error("Anthropic API returned " + response.status + ": "
        + (answer && answer.error && answer.error.message || response.text.substring(0, 500)));
    }
    const roundUsage = require("./anthropic-pricing").priceUsage(answer.model || options.model, answer.usage) || null;
    for (const key of ["input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"]) { usage[key] += Number(roundUsage && roundUsage[key]) || 0; }
    if (Number.isFinite(roundUsage?.cost_usd)) usage.cost_usd = (usage.cost_usd || 0) + roundUsage.cost_usd;
    else usage.cost_missing = (usage.cost_missing || 0) + 1;
    const calls = (answer.content || []).filter(block => block.type === "tool_use");
    const final = calls.find(call => call.name === "submit_vertex_answer");
    if (final) {
      if(await retryAnswer(final.input)){options.onModelCall?.({model:answer.model||options.model,usage:roundUsage,text:"[Draft withheld by orchestrator review]",withheld:true});continue;}
      if (options.onModelCall) options.onModelCall({ model: answer.model || options.model, usage: roundUsage, text: options.structuredResult?JSON.stringify(final.input):final.input?.answer || "" });
      return { plan: final.input, model: options.model, usage };
    }
    const responseText = (answer.content || []).filter(block => block.type === "text")
      .map(block => block.text || "").join("\n").trim();
    if (!calls.length && options.structuredResult){
      options.onModelCall?.({model:answer.model||options.model,usage:roundUsage,text:responseText});
      if(answer.stop_reason==="refusal")throw new Error("Anthropic refused the structured request.");
      let structured;try{structured=JSON.parse(responseText);}catch(_){throw Object.assign(new Error("Anthropic returned invalid structured JSON."),{code:"STRUCTURED_FORMAT"});}
      return {plan:structured,model:options.model,usage};
    }
    if (!calls.length) {
      // The Messages API is allowed to answer with text even when tools were
      // offered. A concise explanation of a supplied method is already a
      // useful completed answer; only navigation is absent in that case.
      if(responseText&&await retryAnswer({answer:responseText,navigation:null})){options.onModelCall?.({model:answer.model||options.model,usage:roundUsage,text:"[Draft withheld by orchestrator review]",withheld:true});continue;}
      if (options.onModelCall) options.onModelCall({ model: answer.model || options.model, usage: roundUsage, text: responseText });
      if (responseText) { return { plan: { answer: responseText, navigation: null }, model: options.model, usage }; }
      throw new Error("Anthropic API answered without text or a VERTEX plan.");
    }
    if (options.onModelCall) options.onModelCall({ model: answer.model || options.model, usage: roundUsage, text: responseText });
    messages.push({ role: "assistant", content: answer.content });
    const results = [];
    let skipRemainingTools = false;
    for (const call of calls) {
      options.signal?.throwIfAborted();
      if (skipRemainingTools || options.shouldYieldTools?.()) {
        skipRemainingTools = true;
        results.push({ type: "tool_result", tool_use_id: call.id, is_error: false, content: JSON.stringify({
          skipped: "The user added new instructions before this tool started. It was not run. Reconsider it under the latest instructions and repeat it only if still needed."
        }) });
        continue;
      }
      let content, isError = false;
      try {
        if (!(options.tools || []).some(tool => tool.name === call.name)) {
          const error=new Error("Anthropic requested an unavailable tool: " + call.name + ". Only supplied functions are available; report the missing capability.");
          if(!options.recoverUnavailableTools)throw Object.assign(error,{orchestratorFatal:true});
          throw error;
        }
        content = require("./tool-result").bound(await options.callTool(call.name, call.input || {})); }
      catch (error) { if(error.orchestratorFatal||options.signal?.aborted)throw error;content = JSON.stringify({ error: error.message }); isError = true; }
      results.push({ type: "tool_result", tool_use_id: call.id, is_error: isError, content });
    }
    messages.push({ role: "user", content: results });
  }
  throw new Error("Anthropic API did not finish the VERTEX plan.");
}

module.exports = { models, ask };
