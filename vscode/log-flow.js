"use strict";

// The log's lightweight graphical index and browser renderer. Full source and answer bodies
// stay behind the promptDetail bridge; the index carries short summaries of service results.
(function (root) {
  function modelName(prompt) {
    return prompt.displayModel || prompt.model || prompt.provider || "Model unknown";
  }
  function timeBreakdown(prompt) {
    const total = Number.isFinite(prompt.time) && Number.isFinite(prompt.end) ? Math.max(0, prompt.end - prompt.time) : 0;
    const open = new Map(), intervals = [];
    for (const event of prompt.events || []) {
      const detail = prompt.details?.[event.detail], id = detail?.tool_id;
      if (!id || !Number.isFinite(event.time)) continue;
      if (event.kind === "tool") open.set(id, event.time);
      else if (event.kind === "tool_result" && open.has(id)) {
        const from = Math.max(prompt.time, open.get(id)), to = Math.min(prompt.end, event.time);
        if (to > from) intervals.push([from, to]);
        open.delete(id);
      }
    }
    intervals.sort((a, b) => a[0] - b[0]);
    let toolMs = 0, edge = -Infinity;
    for (const [from, to] of intervals) { toolMs += Math.max(0, to - Math.max(from, edge)); edge = Math.max(edge, to); }
    toolMs = Math.min(total, toolMs);
    return { totalMs: total, toolMs, modelHostMs: total - toolMs, incompleteTools: open.size > 0 };
  }
  // A CLI run is an aggregate, not another model call. Show only fields the provider recorded.
  function providerUsage(detail) {
    if (!/^Provider usage \(cli_run\)$/.test(detail?.type || "")) return [];
    let data;
    try { data = JSON.parse(detail.text); } catch { return []; }
    const response = data?.response;
    if (!response || typeof response !== "object") return [];
    const lines = [], numeric = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
    const money = value => "$" + value.toLocaleString("en-US", { maximumFractionDigits: 8, useGrouping: false });
    if (numeric(response.total_cost_usd)) lines.push((data.provider === "codemie" ? "Estimated" : "Provider-reported") + " run cost · " + money(response.total_cost_usd));
    const tokens = (usage, fields) => fields.filter(([key]) => numeric(usage?.[key]))
      .map(([key, label]) => usage[key].toLocaleString() + " " + label).join(" · ");
    const total = tokens(response.usage, [["input_tokens", "input"], ["output_tokens", "output"], ["cache_read_input_tokens", "cache read"], ["cache_creation_input_tokens", "cache write"]]);
    if (total) lines.push("Run tokens · " + total);
    if (response.modelUsage && typeof response.modelUsage === "object" && !Array.isArray(response.modelUsage)) {
      const models = Object.entries(response.modelUsage), single = models.length === 1;
      if (single) lines.push("Run model · " + String(models[0][0]).slice(0, 120));
      const fields = [["inputTokens", "input", "input_tokens"], ["outputTokens", "output", "output_tokens"],
        ["cacheReadInputTokens", "cache read", "cache_read_input_tokens"], ["cacheCreationInputTokens", "cache write", "cache_creation_input_tokens"]];
      for (const [model, usage] of models.slice(0, 50)) {
        // A single model can repeat the run values. Suppress only identical recorded fields;
        // missing or different values, and multi-model breakdowns, remain visible.
        const parts = tokens(usage, fields.filter(([key, , totalKey]) => !single || !numeric(response.usage?.[totalKey]) || usage?.[key] !== response.usage[totalKey]));
        const cost = numeric(usage?.costUSD) && !(single && numeric(response.total_cost_usd) && usage.costUSD === response.total_cost_usd)
          ? (data.provider === "codemie" ? "estimated " : "provider-reported ") + money(usage.costUSD) : "";
        if (parts || cost) lines.push(String(model).slice(0, 120) + " · " + [parts, cost].filter(Boolean).join(" · "));
      }
    }
    return lines;
  }

  function recognitionText(text) {
    const value = String(text || "");
    try { const parsed = JSON.parse(value); return typeof parsed?.answer === "string" ? parsed.answer : value; }
    catch { return value; }
  }

  function shellQuote(value) {
    return "'" + String(value).replace(/'/g, "'\\''") + "'";
  }

  function shellEquivalent(name, input) {
    if (name === "Grep") {
      const flags = "-REn" + (input.ignore_case ? "i" : "") + (input.glob ? " --include=" + shellQuote(input.glob) : "");
      return "grep " + flags + " -- " + shellQuote(input.pattern || "") + " " + shellQuote(input.path || ".");
    }
    if (name === "Glob") return "find " + shellQuote(input.path || ".") + " -type f -name " + shellQuote(input.pattern || "*");
    return "";
  }

  function firstAutomaticTopic(report) {
    return report?.status === "fallback" && report.beforeMessages === 0 && report.topic && report.reason === "No previous topics to compare; full history retained.";
  }

  // A call's arguments: kept as data for file tools, otherwise only in the text under the tool's name.
  function callInput(detail) {
    if (Object.keys(detail.input || {}).length) return detail.input;
    try { return JSON.parse(String(detail.text || "").slice(String(detail.text || "").indexOf("\n") + 1)) || {}; } catch { return {}; }
  }
  /* The report runs a prompt recorded, and the calls that made or read each: tool ID -> run. A call that reads a
     history names its run by the whole ID or its first characters. */
  function reportRuns(details) {
    const runs = [], byCall = new Map();
    for (const call of details.filter(d => d.type === "tool" && d.tool_id)) {
      const input = callInput(call);
      if (/^(?:sap_run_report|run_abap_transpiler)$/.test(call.name) && call.recording) {
        let steps;
        try { steps = JSON.parse(details.find(d => d.type === "tool result" && d.tool_id === call.tool_id).text).recorded_steps; } catch { /* a result logged without its text */ }
        const chosen = Object.entries(input.selection || {}).map(([name, value]) => /^(?:x|true)$/i.test(String(value)) ? name
          : name + "=" + (typeof value === "object" ? JSON.stringify(value) : value)).join(", ");
        const run = { id: call.recording.id, recording: call.recording, title: String(input.program || input.object_name || "Report") + " · " + (chosen || "default selection").slice(0, 80),
          label: call.recording.id.slice(0, 8) + (Number.isSafeInteger(steps) ? " · " + steps + " steps" : "") };
        runs.push(run); byCall.set(call.tool_id, run);
      } else if (typeof input.run_id === "string" && input.run_id.length >= 8) {
        const run = runs.find(item => item.id.startsWith(input.run_id));
        if (run) byCall.set(call.tool_id, run);
      }
    }
    return byCall;
  }
  function summary(prompt) {
    const details = prompt.details || [], timeline = prompt.timeline || [], runs = reportRuns(details);
    const calls = details.filter(d => d.type === "tool");
    const checks = calls.filter(d => /^(?:Verification|Lint|Tests?)$/i.test(d.name || ""));
    const reviews = calls.filter(d => d.name === "Review");
    const jev = details.map((detail, index) => ({ ...detail, detailIndex: index })).filter(d => /Jev|Skill search|Orchestrator|Recovery:/i.test(d.type || ""));
    if (!jev.length && prompt.decision) jev.push({ type: prompt.decision.web_intent ? "Web intent (Jev)" : "Jev decision", section: "Model answer" });
    // The first of each counts, as the log is read in order.
    const first = pairs => { const found = new Map(); for (const [key, value] of pairs) if (!found.has(key)) found.set(key, value); return found; };
    const eventOf = first((prompt.events || []).map(event => [event.detail, event]));
    const results = first(details.filter(d => d.type === "tool result").map(d => [d.tool_id, d]));
    const callAt = first(details.map((d, index) => [d.tool_id, index]).filter(([, index]) => details[index].type === "tool"));
    const eventTime = index => eventOf.get(index)?.time || prompt.time || 0;
    const resultOf = call => results.get(call.tool_id);
    const stateOf = call => {
      const result = resultOf(call), text = result?.text || "";
      if (/automatic checks: FAILED/.test(text)) return "failed";
      if (/automatic checks: UNVERIFIED/.test(text)) return "unverified";
      if (/automatic checks: PASSED/.test(text)) return "passed";
      if (result?.failed) return "failed";
      return result ? "recorded" : "unknown";
    };
    const models = timeline.filter(t => t.kind === "model");
    const answerText = details.filter(d => d.type === "answer").map(d => d.text || "").join("\n");
    const choice = /^Answer:\s*(.+)$/m.exec(answerText)?.[1] || "";
    const confidence = /^Confidence:\s*(.+)$/m.exec(answerText)?.[1] || "";
    const probability = choice && answerText.split(/\r?\n/).find(line => line.startsWith(choice + ": "))?.slice(choice.length + 2) || "";
    let toolNumber = 0;
    const stepItems = timeline.filter(item => item.kind === "tool").map(item => {
      const at = callAt.get(item.tool_id), call = details[at];
      const input = call?.input || {};
      const detail = input.file_path || input.pattern || input.description || input.command || "Recorded call";
      return { kind: "tool", label: "Tool " + (++toolNumber) + " · " + (call?.name || "unknown"),
        detail: String(detail).replace(/\s+/g, " ").slice(0, 100), time: eventTime(at ?? -1) };
    });
    // Notes in a row are one group, named by the first; the tools after them belong to it until the next note.
    let noteEventIndex = null, notePreview = "", inNotes = false, modelRound = 0;
    const eventItems = (prompt.events || []).map((event, order) => {
      if (event.kind === "note") {
        if (!inNotes) noteEventIndex = order;
        inNotes = true;
        const text = (prompt.operation === "Screenshot recognition" ? recognitionText(event.model?.text) : String(event.model?.text || "")).replace(/\s+/g, " ").trim();
        notePreview = String(event.model?.text || "").split(/\r?\n/).map(line => line.trim()).find(Boolean)?.slice(0, 110) || "";
        return { kind: "note", title: "Thinking", time: event.time || prompt.time || 0, order,
          preview: text.slice(0, 600), noteEventIndex, notePreview, state: "recorded" };
      }
      inNotes = false;
      // Provider responses are model-processing steps. Hiding them makes tool calls
      // look as if they happened before the model was started.
      if (event.kind === "model") {
        noteEventIndex = null;
        const events = prompt.events || [], detailIndices = [], noteEventIndices = [];
        let end = order + 1;
        while (end < events.length && events[end].kind !== "model" && events[end].kind !== "request") end++;
        // CLI text can arrive before its response metadata. Consecutive notes immediately
        // before the next response belong to that response, not the preceding tool round.
        // In an open run the next response has not arrived yet, so the same notes stay out of this round.
        let trailingNotes = end;
        if (events[end]?.kind === "model" || (prompt.open === true && end >= events.length))
          while (trailingNotes > order + 1 && events[trailingNotes - 1].kind === "note") trailingNotes--;
        for (let index = order - 1; index >= 0 && events[index].kind === "note"; index--) noteEventIndices.unshift(index);
        for (let index = order + 1; index < end; index++) {
          const item = events[index], detail = details[item.detail];
          if (detail?.type === "answer" || detail?.type === "tool") detailIndices.push(item.detail);
          if (item.kind === "note" && index < trailingNotes) noteEventIndices.push(index);
        }
        const round = ++modelRound, linked = detailIndices.map(index => details[index]);
        const toolCalls = linked.filter(detail => detail.type === "tool");
        const compact = value => String(value || "").replace(/\s+/g, " ").trim();
        const text = linked.filter(detail => detail.type === "answer").map(detail => detail.text || "").join("\n")
          || noteEventIndices.map(index => events[index].model?.text || "").join("\n");
        const toolPreview = toolCalls.slice(0, 3).map(detail => {
          const input = detail.input || {}, name = detail.name || "Tool";
          return name + (input.description || input.file_path || input.pattern || input.command
            ? ": " + compact(input.description || input.file_path || input.pattern || input.command).slice(0, 70) : "");
        }).join(" · ");
        const outcome = toolCalls.length ? toolCalls.length + (toolCalls.length === 1 ? " tool call" : " tool calls")
          : text ? "Text response" : "Metadata only";
        const usage = event.model?.usage || {}, tokenInfo = [];
        for (const [key, label] of [["input_tokens", "in"], ["output_tokens", "out"]]) {
          if (Number.isFinite(usage[key])) tokenInfo.push(Number(usage[key]).toLocaleString() + " " + label);
        }
        return { kind: "model", title: "LLM processing · round " + round,
          time: event.time || prompt.time || 0, order, model: event.model, detailIndices, noteEventIndices, round, toolCount: toolCalls.length,
          preview: compact(toolPreview || (prompt.operation === "Screenshot recognition" ? recognitionText(text) : text)).slice(0, 360),
          label: [modelName(prompt), outcome, ...tokenInfo].join(" · "),
          state: "recorded" };
      }
      if (event.kind === "user_interjection") {
        noteEventIndex = null;
        return { kind: "user_interjection", title: "User addition",
          time: event.time || prompt.time || 0, order, preview: event.text || "Question text not logged",
          label: event.state === "sent" ? "Added to the next model request" : "Queued · not yet sent to the model", state: "recorded" };
      }
      const detail = details[event.detail];
      const input = detail?.input || {};
      const toolName = detail?.name || event.tool || "Tool";
      const toolExplanation = input.description ? "Purpose: " + input.description
        : toolName === "Bash" && input.command ? "Command: " + input.command
        : toolName === "Glob" && input.pattern ? "Pattern: " + input.pattern + (input.path ? " · in " + input.path : "")
        : toolName === "Grep" && input.pattern ? "Pattern: " + input.pattern + (input.path ? " · in " + input.path : "")
        : input.file_path || input.path || input.pattern || input.action || "";
      const toolCommand = event.kind === "tool" && detail && (toolName === "Bash" && input.command
        ? "Command: $ " + String(input.command).slice(0, 500)
        : (toolName === "Grep" || toolName === "Glob")
          ? "Original LLM call: " + toolName + "(" + JSON.stringify(input) + ")\nApproximate shell equivalent: $ " + shellEquivalent(toolName, input)
          : "");
      const title = event.kind === "request" ? event.apiRequest ? String(event.provider || "API") + " HTTP request" : "LLM request with system prompt and tools" : event.kind === "tool_result" ? (event.tool || "Tool") + " result"
        : event.kind === "tool" ? toolName
        : detail?.routing?.kind === "context_selection" ? "Context selection · Full history"
        : firstAutomaticTopic(detail?.routing) ? "First topic created automatically · Jev not called"
        : detail?.routing?.status === "skill" ? "Skill search"
        : detail?.type === "answer" ? "Response" : detail?.type || "Recorded step";
      const preview = event.kind === "request"
        ? event.apiRequest ? "Serialized request body · complete Read results omitted from saved details" : String(prompt.text || "").replace(/\s+/g, " ").slice(0, 180)
        : detail?.stopReason || (detail?.type === "answer"
          ? (prompt.operation === "Screenshot recognition" ? recognitionText(detail.text) : String(detail.text || "")).replace(/\s+/g, " ").slice(0, 180)
          : detail?.type === "thinking"
            ? String(detail.text || "").split(/\r?\n/).map(line => line.replace(/^\s*(?:#{1,6}\s+|[-*]\s+|\d+[.)]\s+)/, "").replace(/\*\*/g, "").trim()).filter(Boolean).join(" ").slice(0, 600)
            : "");
      let operationPreview = "", operationDiff = null;
      if (event.kind === "tool" && detail) {
        const result = detail.tool_id ? resultOf(detail) : null;
        const input = callInput(detail);
        const compact = value => String(value || "").replace(/\s+/g, " ").trim();
        if (detail.name === "Edit" && result && !result.failed && typeof input.old_string === "string" && typeof input.new_string === "string") {
          const before = input.old_string.split(/\r?\n/), after = input.new_string.split(/\r?\n/);
          let start = 0;
          while (start < before.length && start < after.length && before[start] === after[start]) start++;
          let endBefore = before.length - 1, endAfter = after.length - 1;
          while (endBefore >= start && endAfter >= start && before[endBefore] === after[endAfter]) { endBefore--; endAfter--; }
          const removed = before.slice(start, endBefore + 1), added = after.slice(start, endAfter + 1);
          const oldLines = removed.slice(0, 2), newLines = added.slice(0, 2);
          operationDiff = { removed: oldLines, added: newLines,
            changes: Array.from({ length: Math.max(oldLines.length, newLines.length) }, (_, index) => {
              const before = index < oldLines.length ? oldLines[index] : null;
              const after = index < newLines.length ? newLines[index] : null;
              if (before === null) return { prefix: "", removed: "", added: after, suffix: "" };
              if (after === null) return { prefix: "", removed: before, added: "", suffix: "" };
              let prefix = 0, suffix = 0;
              while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
              while (suffix < before.length - prefix && suffix < after.length - prefix
                && before[before.length - suffix - 1] === after[after.length - suffix - 1]) suffix++;
              const overlap = Math.max(before.slice(0, prefix).trim().length, suffix ? before.slice(before.length - suffix).trim().length : 0);
              if (overlap < 2) return [
                { prefix: "", removed: before, added: "", suffix: "" },
                { prefix: "", removed: "", added: after, suffix: "" }
              ];
              return { prefix: before.slice(0, prefix), removed: before.slice(prefix, before.length - suffix),
                added: after.slice(prefix, after.length - suffix), suffix: suffix ? before.slice(-suffix) : "" };
            }).flatMap(change => Array.isArray(change) ? change : [change]) };
        } else if (detail.name === "Write" && result && !result.failed && Array.isArray(result.changePreview?.removed) && Array.isArray(result.changePreview?.added)) {
          const removed = result.changePreview.removed.slice(0, 2).filter(line => typeof line === "string");
          const added = result.changePreview.added.slice(0, 2).filter(line => typeof line === "string");
          operationDiff = { removed, added, changes: [
            ...removed.map(line => ({ prefix: "", removed: line, added: "", suffix: "" })),
            ...added.map(line => ({ prefix: "", removed: "", added: line, suffix: "" }))
          ] };
        } else {
          let answer = result?.text || "";
          let data = answer;
          // Most results are plain text: a failed JSON.parse of each was most of a long list's cost.
          for (let depth = 0; depth < 4 && typeof data === "string" && /^\s*[[{"\-\dtfn]/.test(data); depth++) {
            try { data = JSON.parse(data); } catch { break; }
          }
          if (detail.name === "Read" && !result?.failed) data = result?.text || "";
          if (data && typeof data === "object" && !Array.isArray(data)) {
            if (detail.name === "Bash") {
              const code = typeof data.code === "number" ? "Exit code: " + data.code : "";
              const output = data.code !== 0 && data.stderr ? data.stderr : data.stdout || data.stderr;
              answer = [code, data.output_truncated ? "Output truncated" : "", output].filter(Boolean).join(" · ");
              if (!answer) answer = result.text;
            } else answer = JSON.stringify(data);
          } else if (typeof data === "string") answer = data;
          answer = compact(answer);
          operationPreview = answer ? "Result: " + answer.slice(0, 240) : result ? "Result recorded (empty)" : "Result not recorded";
        }
      }
      const usagePreview = providerUsage(detail);
      const measuredResult = event.kind === "tool" && detail ? resultOf(detail) : null;
      const metrics = [];
      if (Number.isSafeInteger(measuredResult?.resultBytes)) metrics.push("C: +" + (measuredResult.resultBytes / 1024).toFixed(1) + " KiB");
      if (Number.isSafeInteger(measuredResult?.changeCounts?.added) && Number.isSafeInteger(measuredResult?.changeCounts?.removed)) {
        const change = measuredResult.changeCounts;
        metrics.push("Code: +" + change.added.toLocaleString() + " / −" + change.removed.toLocaleString() + " chars"
          + (Number.isSafeInteger(change.addedBytes) && Number.isSafeInteger(change.removedBytes)
            ? " · +" + change.addedBytes.toLocaleString() + " / −" + change.removedBytes.toLocaleString() + " B" : ""));
      }
      const requestSize = event.apiRequest ? null : event.contextSize || prompt.contextSize;
      if (event.kind === "request" && Number.isSafeInteger(requestSize?.bytes)) metrics.push((event.apiRequest ? "API body C: " : "Prepared C: ") + requestSize.bytes.toLocaleString() + " B");
      if (event.apiRequest && Number.isSafeInteger(event.requestSize?.bytes)) metrics.push("HTTP body: " + event.requestSize.bytes.toLocaleString() + " B");
      return { kind: event.kind, title: String(title).replace(/\s+/g," ").slice(0,110), time: event.time || prompt.time || 0, order,
        ...(usagePreview.length ? { usagePreview: usagePreview.slice(0, 4) } : {}), ...(metrics.length ? { metrics: metrics.join(" · ") } : {}),
        ...(Number.isSafeInteger(measuredResult?.resultBytes) && measuredResult.resultBytes >= 0 ? { resultBytes: measuredResult.resultBytes } : {}),
        ...(Number.isSafeInteger(measuredResult?.changeCounts?.added) && Number.isSafeInteger(measuredResult?.changeCounts?.removed)
          ? { changeCounts: { added: measuredResult.changeCounts.added, removed: measuredResult.changeCounts.removed,
            ...(Number.isSafeInteger(measuredResult.changeCounts.addedBytes) && Number.isSafeInteger(measuredResult.changeCounts.removedBytes)
              ? { addedBytes: measuredResult.changeCounts.addedBytes, removedBytes: measuredResult.changeCounts.removedBytes } : {}) } } : {}),
        ...(preview ? { preview } : {}), ...(toolCommand ? { toolCommand } : {}), ...(operationPreview ? { operationPreview } : {}), ...(operationDiff ? { operationDiff } : {}), detailIndex: event.detail, detailIndices: event.kind === "request" ? event.details : undefined,
        skillName: detail?.routing?.skill || detail?.routing?.candidate, skillStatus: detail?.routing?.status,
        skillProbability: detail?.routing?.probability,
        ...(event.kind === "tool" && toolExplanation ? { explanation: String(toolExplanation).replace(/\s+/g," ").slice(0,160) } : {}),
        noteEventIndex, notePreview,
        fileName: String(detail?.input?.file_path || detail?.input?.path || "").split(/[\\/]/).pop(),
        ...(event.kind === "tool" && runs.has(detail?.tool_id) ? { run: runs.get(detail.tool_id) } : {}),
        toolId: detail?.tool_id || "", state: detail?.type === "tool" && checks.includes(detail) ? stateOf(detail) : detail?.failed ? "failed" : "recorded" };
    }).filter(Boolean);
    const routing = details.findLast(d => d.routing?.contextReduction)?.routing;
    const reduction = routing?.contextReduction || prompt.contextReduction;
    const requestDetail = details.find(d => d.type === "Model request and context" && typeof d.historySource === "string");
    let contextComposition = prompt.contextSize?.contextComposition || null;
    if (!contextComposition && requestDetail) {
      const source = requestDetail.historySource;
      const marker = source.indexOf("Previous conversation (historical context,");
      const start = marker < 0 ? -1 : source.indexOf("[",marker);
      const escapedHistory = start < 0 ? null : source.slice(start).match(/^\[\\n[\s\S]*?\\n\](?=\\n\\n|\r?\n|$)/);
      let end = -1, depth = 0, quoted = false, escaped = false;
      for (let i=start; i>=0 && i<source.length; i++) {
        const ch=source[i];
        if (quoted) { if (escaped) escaped=false; else if (ch==="\\") escaped=true; else if (ch==='"') quoted=false; }
        else if (ch==='"') quoted=true;
        else if (ch==="[" || ch==="{") depth++;
        else if (ch==="]" || ch==="}") { if (--depth===0) {end=i+1;break;} }
      }
      let historyText = start>=0 && end>start ? source.slice(start,end) : "";
      if (escapedHistory) { historyText=JSON.parse('"'+escapedHistory[0]+'"'); end=start+escapedHistory[0].length; }
      try {
        if (marker >= 0 && !historyText) throw new Error("History unavailable");
        const history = historyText ? JSON.parse(historyText) : [];
        const bytes = value => new TextEncoder().encode(value).length;
        const messages = history.map(({tool_history, ...message})=>message);
        const calls = history.flatMap(message=>Array.isArray(message.tool_history)?message.tool_history:[]);
        const toolBytes = calls.reduce((sum,call)=>sum+bytes(JSON.stringify(call.result ?? "")),0);
        const messageBytes = bytes(JSON.stringify(messages)) + bytes(String(prompt.text || ""));
        const instructions = details.find(d=>d.type==="VERTEX instructions")?.text || "";
        let remainder = historyText ? source.slice(0,marker) + source.slice(end) : source;
        if (prompt.text && prompt.text !== "[not logged]") remainder = remainder.replace(String(prompt.text), "");
        const systemBytes = bytes(instructions) + bytes(remainder);
        const files = calls.filter(call=>call && call.result !== undefined && !call.omitted).map(call=>({name:call?.arguments?.object_name || call?.arguments?.file_path || call?.tool || "Tool result",bytes:bytes(JSON.stringify(call.result))})).filter(file=>file.bytes>2);
        contextComposition = {systemBytes, messageBytes, toolBytes, files, sanitized:true};
      } catch { /* Unparseable historical requests have no reliable breakdown. */ }
    }
    if (contextComposition) {
      // Omitted history calls carry no result and were not sent; they are not files.
      const historyFiles = (contextComposition.files || []).filter(file => !(file.bytes <= 2 && file.tool && file.name === file.tool && !file.path && !file.object_name));
      // Results read during this prompt's own rounds are resent in every later round: the last round carries all of them.
      const roundFiles = details.filter(d => d?.type === "tool" && d.tool_id).map(d => {
        const result = resultOf(d), input = d.input || {};
        if (!Number.isSafeInteger(result?.resultBytes) || result.resultBytes <= 0) return null;
        const path = input.file_path || input.path || "";
        return { name: input.object_name || path || d.name || "Tool result", bytes: result.resultBytes, tool: String(d.name || ""), current: true, tool_id: String(d.tool_id),
          ...(input.object_name ? { object_name: String(input.object_name) } : {}), ...(input.object_type ? { object_type: String(input.object_type) } : {}),
          ...(path ? { path: String(path) } : {}) };
      }).filter(Boolean);
      const historyBytes = historyFiles.reduce((sum, file) => sum + file.bytes, 0), roundBytes = roundFiles.reduce((sum, file) => sum + file.bytes, 0);
      contextComposition = { ...contextComposition, files: historyFiles.concat(roundFiles), toolBytes: historyBytes + roundBytes,
        ...(roundFiles.length ? { roundBytes } : {}) };
    }
    return {
      timing: timeBreakdown(prompt),
      contextComposition,
      screenshots: (prompt.screenshots || []).map((shot, index) => ({ title: "Screenshot " + (index + 1), preview: String(shot.description || "Image attachment").replace(/\s+/g, " ").slice(0, 110), ...(typeof shot.file === "string" && shot.file ? {file:shot.file} : {}) })),
      contextReduction: reduction ? { skill: routing?.skill || null, estimatedSavedTokens: reduction.estimatedSavedTokens, estimatedTopicSavedTokens: reduction.estimatedTopicSavedTokens,
        estimatedDuplicateSavedTokens: reduction.estimatedDuplicateSavedTokens, beforeCharacters: reduction.beforeCharacters,
        topicAfterCharacters: reduction.topicAfterCharacters, afterCharacters: reduction.afterCharacters, skillCharacters: reduction.skillCharacters,
        currentPromptCharacters: reduction.currentPromptCharacters, method: reduction.method, reconstructed: Boolean(reduction.reconstructed),
        blocks: (reduction.blocks || []).map(block => ({ index: block.index, role: block.role, sourcePromptNumber: block.sourcePromptNumber,
          topicId: block.topicId, topic: String(block.topic || "").slice(0, 80),
          included: Boolean(block.included), reason:block.reason, preferredPromptNumber:block.preferredPromptNumber,
          estimatedTokens: block.estimatedTokens, preview: String(block.preview || "").slice(0, 100) })) } : null,
      jev: jev.map(d => ({ label: firstAutomaticTopic(d.routing) ? "First topic created automatically · Jev not called" : d.type, time: eventTime(d.detailIndex),
        detail: /^Recovery: started$/i.test(d.type) ? "Automatic retry started"
          : /^Recovery: finished$/i.test(d.type) ? "Automatic retry completed"
          : /^Recovery: awaiting user$/i.test(d.type) ? "Waiting for user continuation"
          : d.verification?.status ? String(d.verification.status).toUpperCase()
          : firstAutomaticTopic(d.routing) ? "No previous messages to compare" : /Topic routing/i.test(d.type) ? (d.routing?.status === "fallback" ? "Routing fallback" : "Topic selected by Jev") : "Recorded operation",
        ...(d.section || firstAutomaticTopic(d.routing) ? { section: d.section || d.type } : {}),
        ...(d.verification?.status ? { state: d.verification.status } : {}) })),
      models: models.length, cliTurns: models.filter(t => t.usageScope === "cli_turn").length, stepItems, eventItems,
      answerPreview: prompt.operation === "Screenshot recognition" ? recognitionText(answerText).replace(/\s+/g, " ").slice(0, 130) : "",
      jevOutcome: /Jev/i.test(prompt.operation || "") && choice ? (probability ? "P " + probability + " · " : "")
        + (confidence ? "C " + confidence + " · " : "") + choice : "",
      tools: calls.filter(d => !checks.includes(d) && !reviews.includes(d)).length,
      checks: checks.map(d => ({ id: d.tool_id, label: d.name, state: stateOf(d) })),
      reviews: reviews.map(d => ({ id: d.tool_id, label: "Review", state: "recorded" })),
      answer: details.some(d => d.type === "answer"), failed: Boolean(prompt.failed)
    };
  }

  function stages(prompt) {
    const flow = prompt.flow || summary(prompt);
    const decisions = flow.jev.map(item => ({ kind: /Orchestrator|Recovery:|First topic created automatically/i.test(item.label) ? "vertex" : "jev", present: true, title: item.label, label: item.detail || "", section: item.section || item.label, state: item.state || "recorded", time: item.time || prompt.time || 0 }));
    const recordedSteps = (flow.stepItems || []).map((item, index) => ({ kind: item.kind, present: true,
      title: item.label, label: item.detail || "", section: "Steps (chronological)", state: "recorded", stepIndex: index, time: item.time || prompt.time || 0 }));
    return [
      { kind: "prompt", present: true, title: "Prompt", label: String(prompt.text || "(prompt text not logged)").replace(/\s+/g, " ").slice(0, 110), section: "User", state: "recorded", time: prompt.time || 0 },
      ...decisions,
      ...recordedSteps,
      { kind: "answer", present: flow.failed || flow.answer, title: "Answer", label: flow.failed ? "Request failed" : "Model answer", section: "Model answer", state: flow.failed ? "failed" : "recorded", time: prompt.end || prompt.time || 0 }
    ].filter(node => node.present);
  }

  function contextStages(prompt, requestNumber) {
    const reduction = prompt.flow?.contextReduction;
    if (!reduction) return [{ kind: "prompt", title: "Context unavailable", label: "This request has no recorded context selection. Older logs cannot show excluded blocks.", state: "unknown" }];
    if (reduction.skill) {
      const before = Number(reduction.beforeCharacters || 0), after = Number(reduction.afterCharacters || 0);
      const excluded = before ? Math.max(0, Math.min(100, Math.round(100 * (before - after) / before))) : 0;
      return [{ kind: "prompt", title: "Skill matched · " + reduction.skill,
        label: excluded + "% of previous conversation excluded", state: "recorded" }];
    }
    const question = String(prompt.text || ""), loggedQuestion = question && question !== "[not logged]";
    const currentCharacters = Number.isFinite(reduction.currentPromptCharacters) ? reduction.currentPromptCharacters : loggedQuestion ? question.length : 0;
    const current = { kind: "included", topicId: prompt.topic?.id || "", estimatedTokens: Math.ceil(currentCharacters / 4), title: (requestNumber ? "Prompt " + requestNumber + " · " : "") + "Included · current question",
      label: "≈ " + Math.ceil(currentCharacters / 4).toLocaleString() + " tokens · " + (loggedQuestion ? question.replace(/\s+/g," ").slice(0,100) : "Question text not logged"), state: "recorded" };
    const blocks = (reduction.blocks || []).filter(block => block.included).map(block => ({ kind: "included", topicId: block.topicId, estimatedTokens: block.estimatedTokens,
      title: (block.sourcePromptNumber ? "From prompt " + block.sourcePromptNumber + " · " : "") + "Included · " + block.role,
      label: (block.topic ? block.topic + " · " : "") + "≈ " + Number(block.estimatedTokens || 0).toLocaleString() + " tokens · " + block.preview,
      state: "recorded", preview: block.preview }));
    const beforeCharacters = Number(reduction.beforeCharacters || 0) + currentCharacters, afterCharacters = Number(reduction.afterCharacters || 0) + currentCharacters;
    const before = Math.ceil(beforeCharacters / 4), after = Math.ceil(afterCharacters / 4), includedPercent = beforeCharacters ? Math.min(100,Math.round(100 * afterCharacters / beforeCharacters)) : 100;
    const numbered=[current,...blocks].map((block,index)=>({...block,title:(index+1)+". "+block.title}));
    const included=numbered;
    const section=(role,items)=>({kind:"section",sectionRole:role,title:(role==="included"?"Included":"Excluded")+" · "+items.length+(items.length===1?" block":" blocks"),
      label:"≈ "+items.reduce((sum,item)=>sum+Number(item.estimatedTokens||0),0).toLocaleString()+" tokens",state:"recorded"});
    return [{ kind: "prompt", title: "Conversation context", label: (reduction.reconstructed ? "Reconstructed · " : "") + includedPercent + "% included · ≈ " + after.toLocaleString() + " / " + before.toLocaleString() + " tokens · ≈ " + Number(reduction.estimatedSavedTokens || 0).toLocaleString() + " saved", state: "recorded" },
      section("included",included),...included];
  }

  function contextStats(groups) {
    let before=0,after=0,covered=0,reconstructed=0,duplicateSaved=0,topicSaved=0,skillSaved=0,unattributedSaved=0;
    for(const group of groups){const prompt=group.prompt,reduction=prompt.flow?.contextReduction;if(!reduction)continue;
      const logged=prompt.text && prompt.text!=="[not logged]"?String(prompt.text).length:0;
      const current=Number.isFinite(reduction.currentPromptCharacters)?reduction.currentPromptCharacters:logged;
      const requestBefore=Math.ceil((Number(reduction.beforeCharacters||0)+current)/4),
        requestAfter=Math.ceil((Number(reduction.afterCharacters||0)+current)/4),requestSaved=Math.max(0,requestBefore-requestAfter);
      before+=requestBefore;after+=requestAfter;
      if(reduction.skill)skillSaved+=requestSaved;
      else if(Number.isFinite(reduction.topicAfterCharacters)){
        const requestTopicAfter=Math.ceil((reduction.topicAfterCharacters+current)/4);
        topicSaved+=Math.max(0,requestBefore-requestTopicAfter);
        duplicateSaved+=Math.max(0,requestTopicAfter-requestAfter);
      }else if((reduction.blocks||[]).some(block=>block.reason==="duplicate"||block.reason==="relevance")){
        const duplicate=Math.min(requestSaved,(reduction.blocks||[]).filter(block=>block.reason==="duplicate"||block.reason==="relevance").reduce((sum,block)=>sum+Number(block.estimatedTokens||0),0));
        duplicateSaved+=duplicate;topicSaved+=requestSaved-duplicate;
      }else if(reduction.reconstructed)unattributedSaved+=requestSaved;
      else topicSaved+=requestSaved;
      covered++;if(reduction.reconstructed)reconstructed++;
    }
    return {before,after,saved:Math.max(0,before-after),percent:before?Math.max(0,Math.round(100*(before-after)/before)):0,
      duplicateSaved,topicSaved,skillSaved,unattributedSaved,covered,total:groups.length,reconstructed};
  }

  function chronologicalStages(prompt, children = []) {
    const flow = prompt.flow || summary(prompt), events = flow.eventItems || [];
    const operationName = value => String(value || "").replace(/ \(Jev\)/, " with Jev").replace(/^Skill match with Jev$/i,"Skill search").toLowerCase();
    const duplicates = new Set(), paired = new Set(), results = new Map();
    children.forEach(child => {
      const match = events.map((event,index)=>({event,index})).filter(({event,index})=>event.kind === "detail" && !duplicates.has(index)
        && operationName(event.title) === operationName(child.operation)).sort((a,b)=>Math.abs(a.event.time-child.time)-Math.abs(b.event.time-child.time))[0];
      if (match) duplicates.add(match.index);
    });
    events.forEach(event=>{if(event.kind === "tool_result" && event.toolId)results.set(event.toolId,event);});
    const userText=String(prompt.text||"Recorded user input").replace(/\s+/g," ").slice(0,180);
    const screenshots=flow.screenshots||[];
    const resultDetails = (prompt.details || []).filter(detail => detail.type === "tool result");
    const measured = resultDetails.filter(detail => Number.isSafeInteger(detail.changeCounts?.added) && Number.isSafeInteger(detail.changeCounts?.removed));
    const byteResults = resultDetails.filter(detail => Number.isSafeInteger(detail.resultBytes));
    const totals = [];
    if (byteResults.length) totals.push("Tool results: " + byteResults.reduce((n, d) => n + d.resultBytes, 0).toLocaleString() + " B (recorded)");
    if (measured.length) {
      const bytesMeasured = measured.filter(d => Number.isSafeInteger(d.changeCounts.addedBytes) && Number.isSafeInteger(d.changeCounts.removedBytes));
      totals.push("Code: +" + measured.reduce((n, d) => n + d.changeCounts.added, 0).toLocaleString()
        + " / −" + measured.reduce((n, d) => n + d.changeCounts.removed, 0).toLocaleString() + " chars (measured edits)"
        + (bytesMeasured.length ? " · +" + bytesMeasured.reduce((n, d) => n + d.changeCounts.addedBytes, 0).toLocaleString()
          + " / −" + bytesMeasured.reduce((n, d) => n + d.changeCounts.removedBytes, 0).toLocaleString() + " B (" + bytesMeasured.length + " measured edits)" : ""));
    }
    const metrics = totals.join(" · ");
    const items = [{kind:"user",title:"User question",label:userText,preview:userText,metrics,time:prompt.time||0,order:0,state:"recorded"},
      ...screenshots.map((shot,index)=>({kind:"screenshot",title:shot.title||"Screenshot "+(index+1),label:shot.preview||"Image attachment",
        screenshot:shot,time:prompt.time||0,order:index+1,state:"recorded"}))];
    events.forEach((event,index)=>{
      if (duplicates.has(index) || event.kind === "tool_result" && paired.has(event.detailIndex)) return;
      if (event.kind === "tool" && results.has(event.toolId)) paired.add(results.get(event.toolId).detailIndex);
      items.push({...event,title:event.kind === "request" ? (modelName(prompt)) + " request with system prompt and tools" : event.title,
        label:event.kind === "tool" ? event.operationPreview || "Open for details" : event.kind === "request"
        ? [modelName(prompt),prompt.contextSize?.estimatedTokens ? "≈ "+Number(prompt.contextSize.estimatedTokens).toLocaleString()+" context tokens" : "Prepared context"].join(" · ")
        : event.title === "Skill search" ? event.skillStatus === "skill"
          ? "Matched " + (event.skillName || "project skill") + " · previous messages excluded"
          : "No match" + (event.skillName ? " · " + event.skillName : "") + (Number.isFinite(event.skillProbability) ? " · " + Math.round(event.skillProbability*100) + "%" : "")
        : event.kind === "model" || event.kind === "user_interjection" ? event.label
        : event.title.startsWith("Orchestrator stopped") ? event.preview
        : event.usagePreview?.length || event.title === "Response" && event.preview ? "" : "Recorded event"});
    });
    children.forEach((child,index)=>items.push({kind:/Jev/i.test(child.operation||"")?"jev":"vertex",title:child.operation === "Topic routing with Jev" ? "Choose topic · Jev" : child.operation === "Skill match with Jev" ? "Skill search" : child.operation||"Technical step",
      label:child.flow?.jevOutcome || child.flow?.answerPreview || modelName(child),time:child.time||0,order:-1000+index,prompt:child,state:"recorded"}));
    const openingRank=item=>item.kind==="user"?0:item.kind==="screenshot"?1:2;
    items.sort((a,b)=>openingRank(a)-openingRank(b)||a.time-b.time||a.order-b.order);
    let toolNumber = 0;
    return items.map((item,index)=>({...item,stepNumber:index+1, ...(item.kind === "tool" ? { toolNumber: ++toolNumber } : {})}));
  }

  function groupPrompts(all) {
    const ordered = all.slice().sort((a, b) => (a.time || 0) - (b.time || 0) || String(a.key).localeCompare(String(b.key)));
    const chats = ordered.filter(p => p.operation === "Chat" || p.operation === "Web search");
    if (!chats.length) return ordered.map(prompt => ({ prompt, children: [] }));
    const groups = chats.map(prompt => ({ prompt, children: [] })), byPrompt = new Map(groups.map(group => [group.prompt, group]));
    for (const item of ordered) {
      if (byPrompt.has(item)) continue;
      const exact = item.relatedTurnId && chats.find(chat => chat.turnId === item.relatedTurnId);
      if (item.relatedTurnId && !exact) { groups.push({ prompt: item, children: [] }); continue; }
      const next = chats.find(chat => (chat.time || 0) >= (item.time || 0));
      const previous = chats.slice().reverse().find(chat => (chat.time || 0) < (item.time || 0));
      const owner = exact || (next && previous
        ? (item.time || 0) - (previous.time || 0) <= (next.time || 0) - (item.time || 0) ? previous : next
        : next || previous);
      if (owner) byPrompt.get(owner).children.push(item);
    }
    return groups.sort((a, b) => (a.prompt.time || 0) - (b.prompt.time || 0));
  }

  function codexStepRounds(timeline) {
    let section = null;
    return timeline.flatMap(node => {
      if (["request", "user_interjection", "answer"].includes(node.kind) || node.title === "Response"
        || /^Provider usage \(cli_run\)$|^Change verification (?:with Jev|\(Jev\))$/.test(node.title)) section = null;
      if (node.kind === "note" || node.kind === "model") section = "model";
      if (node.kind !== "tool") return [node];
      if (/^(?:verification|review)$/i.test(node.title)) {
        section = null;
        return [node];
      }
      const editing = node.title === "Edit" || node.title === "VERTEX Edit retry";
      const next = editing ? "edit" : "tools";
      if (section === next || (!editing && section === "model")) return [node];
      section = next;
      return [{ kind: "model", title: editing ? "Edit group" : "Inferred model processing",
        label: "Inferred from tool calls · response metadata not recorded", time: node.time,
        detailIndices: [], noteEventIndices: [], inferredEdit: editing, inferredTools: !editing, state: "unknown" }, node];
    });
  }

  /* Each report run gets a card of its own above its calls, as a model round has. */
  function runRounds(timeline) {
    const out = [];
    let current = null;
    for (const node of timeline) {
      const previous = out[out.length - 1];
      if (node.kind === "tool" && node.run && node.run.id !== current) {
        if (previous?.inferredTools) out.pop();
        out.push({ kind: "model", title: node.run.title, label: node.run.label, time: node.time, detailIndices: [], noteEventIndices: [], runCard: node.run, state: "recorded" });
        current = node.run.id;
      } else if (current && !node.run) {
        if (node.kind === "tool" && !/^(?:verification|review)$/i.test(node.title || "")) out.push({ kind: "model", title: "Inferred model processing",
          label: "Inferred from tool calls · response metadata not recorded", time: node.time, detailIndices: [], noteEventIndices: [], inferredTools: true, state: "unknown" });
        current = null;
      }
      out.push(node);
    }
    return out;
  }

  function groupUsage(group,kind="model") {
    const result = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, costReported: false, costMissing: false, costEstimated: false };
    for (const item of [group.prompt,...(group.children || [])].filter(Boolean)) {
      if ((item.costKind === "jev" ? "jev" : "model") !== kind) continue;
      const usage = item.usage || {};
      for (const key of ["input","output","cacheRead","cacheWrite"]) result[key] += Number(usage[key] || 0);
      const used = ["input","output","cacheRead","cacheWrite"].some(key => Number(usage[key] || 0) > 0);
      if (Number.isFinite(usage.cost)) { result.cost += usage.cost; result.costReported = true; result.costEstimated ||= Boolean(usage.costEstimated); }
      else if (used || Number(usage.costMissing || 0) > 0) result.costMissing = true;
    }
    return result;
  }

  function usageLines(usage) {
    const total = usage.input + usage.cacheRead + usage.cacheWrite;
    const tokens = "Spent " + total.toLocaleString() + " in (" + usage.input.toLocaleString() + " new, "
      + usage.cacheRead.toLocaleString() + " cache read"
      + (usage.cacheWrite ? ", " + usage.cacheWrite.toLocaleString() + " cache write" : "") + ") · " + usage.output.toLocaleString() + " out";
    const money = !usage.costReported ? "Cost not reported" : (usage.costEstimated ? "Estimated" : "Reported")
      + " cost " + (usage.costEstimated ? "≈ " : "") + "$" + usage.cost.toFixed(6)
      + (usage.costMissing ? " · partial; total unavailable" : "");
    return [tokens, money];
  }

  function mount(rootElement, session, options) {
    const doc = rootElement.ownerDocument, win = doc.defaultView;
    const make = (tag, cls, text) => { const node = doc.createElement(tag); node.className = cls || ""; if (text !== undefined) node.textContent = text; return node; };
    const shell = make("div", "log-flow"), toolbar = make("div", "list-tools");
    const mode = make("span", "vertex-segment-toggle"); mode.setAttribute("role", "group"); mode.setAttribute("aria-label", "Flow content");
    const stepButton = make("button", "active", "Step"), stepsButton = make("button", "", "Timeline"), contextButton = make("button", "", "Context");
    stepButton.type = stepsButton.type = contextButton.type = "button"; stepButton.setAttribute("aria-pressed", "true"); stepsButton.setAttribute("aria-pressed", "false"); contextButton.setAttribute("aria-pressed", "false");
    mode.append(stepButton, stepsButton, contextButton); toolbar.appendChild(mode);
    const topicFilter = make("select", "flow-topic-select"); topicFilter.setAttribute("aria-label", "Filter prompts by topic"); topicFilter.title = "Show prompts from one topic";
    toolbar.appendChild(topicFilter);
    const stepSelect = make("select", "flow-step-select"); stepSelect.setAttribute("aria-label", "Choose prompt step"); stepSelect.title = "Choose a prompt to inspect";
    topicFilter.after(stepSelect);
    const previous = make("button", "", "←"), next = make("button", "", "→"), range = make("span", "muted");
    previous.title = "Previous prompts"; next.title = "Next prompts";
    const fit = make("button", "", "Fit"), zoomOut = make("button", "", "−"), zoomIn = make("button", "", "+"), zoomLabel = make("span", "muted flow-zoom", "100%");
    fit.title = "Fit prompts to the viewport"; zoomOut.title = "Zoom out"; zoomIn.title = "Zoom in";
    [previous, next, range, zoomOut, zoomLabel, zoomIn, fit].forEach(node => { if (node.tagName === "BUTTON") node.type = "button"; toolbar.appendChild(node); });
    shell.appendChild(toolbar);
    const hint = make("div", "muted flow-hint", "Top → bottom: recorded stages. Left → right: prompts. Click a block to open its details. Ctrl + wheel zooms at the pointer.");
    shell.appendChild(hint);
    const stats = make("div", "flow-stats"); stats.hidden = true; shell.appendChild(stats);
    const stage = make("div", "flow-stage"), viewport = make("div", "flow-viewport"), world = make("div", "flow-world");
    viewport.tabIndex = 0; viewport.setAttribute("aria-label", "Conversation flow; scroll horizontally for prompts");
    const space = make("div", "flow-space"); space.appendChild(world); viewport.appendChild(space); stage.appendChild(viewport); shell.appendChild(stage);
    const dialog = make("dialog", "flow-dialog"), dialogHead = make("div", "flow-dialog-head"), dialogTitle = make("strong"), close = make("button", "", "Close"), dialogPrompt = make("div", "flow-dialog-prompt");
    Object.assign(dialogPrompt.style, { color: "var(--vscode-descriptionForeground)", margin: "6px 0" });
    const inspector = make("div", "flow-inspector"); inspector.setAttribute("aria-live", "polite");
    close.type = "button"; close.onclick = () => dialog.close();
    dialogHead.append(dialogTitle, close); dialog.append(dialogHead, dialogPrompt, inspector); shell.appendChild(dialog);
    rootElement.appendChild(shell);
    let renderer = null, scene = null, camera = null, geometry = null, frame = 0, disposed = false, page = 0, zoom = 1, selectedKey = "", view = "steps";
    const revealTimers = new Set();
    const followRight = options?.followRight === true;
    let followedWidth = null, followedItemCount = Number.isInteger(options?.state?.followedItemCount) ? options.state.followedItemCount : null;
    const pageSize = 48, prompts = groupPrompts(session.prompts || []), meshes = [], nodes = [];
    let selectedPrompt = Math.max(0, prompts.length - 1);
    const state = options?.state || {};
    followedWidth = Number.isFinite(state.followedWidth) ? state.followedWidth : null;
    let followPaused=state.followPaused===true,lastScrollLeft=Number(state.scrollLeft)||0;
    selectedPrompt = Math.max(0, Math.min(Number.isInteger(state.selectedPrompt) ? state.selectedPrompt : selectedPrompt, Math.max(0, prompts.length - 1)));
    const requestedPrompt = options?.promptKey ? prompts.findIndex(group => group.prompt.key === options.promptKey) : -1;
    if (requestedPrompt >= 0) {
      selectedPrompt = requestedPrompt;
      Object.assign(state, { view: "step", page: 0, scrollLeft: 0, scrollTop: 0 });
    }
    let selectedTopic = typeof state.topicFilter === "string" ? state.topicFilter : "all";
    const topicOptions = new Map();
    let hasUntagged = false;
    prompts.forEach(group => {
      const topic = group.prompt.topic;
      if (!topic?.id) { hasUntagged = true; return; }
      if (!topicOptions.has(topic.id)) topicOptions.set(topic.id, topic.label || "");
    });
    const fillFilters = () => {
      topicFilter.replaceChildren();
      const all = make("option", "", "All topics"); all.value = "all"; topicFilter.appendChild(all);
      if (hasUntagged) { const unassigned = make("option", "", "Without a topic"); unassigned.value = "unassigned"; topicFilter.appendChild(unassigned); }
      [...topicOptions.entries()].sort((a,b)=>a[0].localeCompare(b[0])).forEach(([id,label])=>{
        const number=Number(id.slice(6))||id, option=make("option","", "T"+number+(label?" · "+label:""));option.value=id;topicFilter.appendChild(option);
      });
      if (![...topicFilter.options].some(option=>option.value===selectedTopic)) selectedTopic="all";
      topicFilter.value=selectedTopic;
      const visible=prompts.map((group,index)=>({group,index})).filter(({group})=>selectedTopic==="all"||(selectedTopic==="unassigned" ? !group.prompt.topic?.id : group.prompt.topic?.id===selectedTopic));
      stepSelect.replaceChildren();
      visible.forEach(({group,index})=>{
        const prompt=group.prompt,question=String(prompt.text||prompt.operation||"Question not logged").replace(/\s+/g," ").slice(0,72);
        const option=make("option","","Prompt "+(index+1)+(prompt.topic?.id?" · T"+(Number(prompt.topic.id.slice(6))||""):"")+" · "+question);
        option.value=String(index);stepSelect.appendChild(option);
      });
      if(visible.length&&!visible.some(item=>item.index===selectedPrompt))selectedPrompt=visible[0].index;
      stepSelect.value=String(selectedPrompt);stepSelect.hidden=true;
      return visible;
    };
    let visiblePrompts=fillFilters();
    const syncSelectorColors=()=>{
      const rgb=win.getComputedStyle(doc.body).backgroundColor.match(/[\d.]+/g)||[0,0,0];
      const luminance=(Number(rgb[0])*299+Number(rgb[1])*587+Number(rgb[2])*114)/1000;
      [topicFilter,stepSelect].forEach(select=>{select.style.colorScheme=luminance<128?"dark":"light";});
    };
    syncSelectorColors();
    page = Math.max(0, Math.min(state.page || 0, Math.ceil(visiblePrompts.length / pageSize) - 1));
    zoom = state.zoom || 1;
    const totals = contextStats(prompts);
    if(totals.covered){
      const headline=make("div","flow-stats-head");
      headline.append(make("strong","flow-stats-saving","≈ "+totals.saved.toLocaleString()+" history tokens omitted"),
        make("span","flow-stats-percent",totals.percent+"% less prior conversation history"));
      const comparison=make("div","flow-stats-comparison","Full history ≈ "+totals.before.toLocaleString()+" → selected history ≈ "+totals.after.toLocaleString()+" tokens · "+totals.covered+"/"+totals.total+" requests measured"+(totals.reconstructed?" · "+totals.reconstructed+" reconstructed":""));
      const reasons=make("div","flow-stats-reasons","Context optimization ≈ "+totals.duplicateSaved.toLocaleString()+" saved · Topic selection ≈ "+totals.topicSaved.toLocaleString()+" saved"+
        (totals.skillSaved?" · Skill match ≈ "+totals.skillSaved.toLocaleString()+" saved":"")+
        (totals.unattributedSaved?" · Older reconstructed logs ≈ "+totals.unattributedSaved.toLocaleString()+" (reason unavailable)":""));
      const bar=make("div","flow-comparison-bar");bar.setAttribute("aria-label",totals.percent+" percent of full conversation context excluded");
      const sent=make("span","flow-bar-included");sent.style.width=(100-totals.percent)+"%";
      const excluded=make("span","flow-bar-excluded");excluded.style.width=totals.percent+"%";
      bar.append(sent,excluded);stats.append(headline,comparison,reasons,bar);
    }else stats.textContent="No recorded context selections in this conversation";
    const colors = { prompt: "--vscode-charts-blue", user: "--vscode-charts-blue", request: "--vscode-charts-blue", included: "--vscode-charts-green", answer: "--vscode-charts-green", model: "--vscode-charts-green", note: "--vscode-charts-purple", tool: "--vscode-charts-orange", steps: "--vscode-charts-orange", jev: "--vscode-charts-purple", excluded: "--vscode-charts-red", vertex: "--vscode-charts-red", checks: "--vscode-charts-yellow", review: "--vscode-charts-purple" };
    function color(variable, fallback) {
      const probe = make("span"); probe.style.color = "var(" + variable + ",var(" + (fallback || "--vscode-editor-foreground") + "))"; shell.appendChild(probe);
      const value = win.getComputedStyle(probe).color; probe.remove(); return value;
    }
    function release() {
      if (scene) { meshes.forEach(mesh => { scene.remove(mesh); mesh.material.dispose(); }); }
      meshes.length = 0;
    }
    function plane(x, y, width, height, fill, opacity) {
      if (!scene) return;
      const mesh = new win.THREE.Mesh(geometry, new win.THREE.MeshBasicMaterial({ color: fill, transparent: true, opacity, depthTest: false, depthWrite: false }));
      mesh.scale.set(width, height, 1); mesh.position.set(x + width / 2, -y - height / 2, 0); mesh.renderOrder = meshes.length; scene.add(mesh); meshes.push(mesh);
    }
    function paint() {
      frame = 0;
      if (disposed || !renderer) return;
      const width = stage.clientWidth, height = stage.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.left = viewport.scrollLeft / zoom; camera.right = (viewport.scrollLeft + width) / zoom;
      camera.top = viewport.scrollTop / zoom; camera.bottom = (viewport.scrollTop + height) / zoom;
      // World y is negative so camera sees the same coordinates as the DOM overlay.
      camera.top *= -1; camera.bottom *= -1; camera.updateProjectionMatrix(); renderer.render(scene, camera);
    }
    const schedule = () => { if (!frame && !disposed) frame = win.requestAnimationFrame(paint); };
    function choose(prompt, node, button) {
      selectedKey = String(prompt.key || prompt.time) + ":" + node.kind + ":" + node.title;
      world.querySelectorAll(".flow-node").forEach(item => item.classList.toggle("selected", item === button));
      // The request is named as such: beside the title it read as the outcome of the step.
      dialogTitle.textContent = node.title + (node.kind === "tool" && node.fileName ? " · " + node.fileName : "");
      const promptText = String(prompt.text || "").replace(/\s+/g, " ").trim();
      dialogPrompt.textContent = promptText ? "Prompt: " + promptText.slice(0, 100) + (promptText.length > 100 ? "…" : "") : "";
      inspector.replaceChildren();
      if (!dialog.open) dialog.showModal();
      options.details(prompt, node, inspector);
    }
    // Context blocks name the prompt they come from by its ordinal among user messages; verify with the recorded preview.
    function sourcePromptOf(row, block) {
      const n = Number(block?.sourcePromptNumber) || 0, flat = value => String(value || "").replace(/\s+/g, " ").trim();
      const userBlock = block?.role === "user" ? block : (row.reduction?.blocks || []).find(b => b.role === "user" && Number(b.sourcePromptNumber) === n);
      const probe = flat(userBlock?.preview).slice(0, 40);
      const matches = group => group && (!probe || flat(group.prompt.text).startsWith(probe) || flat(group.prompt.text).includes(probe));
      if (n && matches(prompts[n - 1])) return prompts[n - 1].prompt;
      if (probe) { const hit = prompts.find(matches); if (hit) return hit.prompt; }
      return null;
    }
    let viewportRestored = false;
    function layout() {
      const scrollLeft = viewportRestored ? viewport.scrollLeft : Number(state.scrollLeft) || 0;
      const scrollTop = viewportRestored ? viewport.scrollTop : Number(state.scrollTop) || 0;
      revealTimers.forEach(timer => win.clearTimeout(timer)); revealTimers.clear();
      release(); world.replaceChildren(); nodes.length = 0;
      visiblePrompts=prompts.map((group,index)=>({group,index})).filter(({group})=>selectedTopic==="all"||(selectedTopic==="unassigned" ? !group.prompt.topic?.id : group.prompt.topic?.id===selectedTopic));
      if(view==="step"&&visiblePrompts.length&&!visiblePrompts.some(item=>item.index===selectedPrompt))selectedPrompt=visiblePrompts[0].index;
      const shownEntries = view === "step" ? visiblePrompts.filter(item=>item.index===selectedPrompt) : view === "context" ? visiblePrompts : visiblePrompts.slice(page * pageSize, (page + 1) * pageSize);
      const shown = shownEntries.map(item=>item.group);
      const blocks = shown.map((group, index) => {
        const prompt = group.prompt;
        if (view === "context") return contextStages(prompt, shownEntries[index].index + 1);
        const technical = item => ({ kind: /Jev/i.test(item.operation || "") ? "jev" : /Orchestrator|Recovery/i.test(item.operation || "") ? "vertex" : "tool", title: item.operation || "Technical step",
          label: item.flow?.jevOutcome || (item.operation === "Screenshot recognition" ? item.flow?.answerPreview : "") || modelName(item),
          section: "User", state: "recorded", prompt: item, time: item.time || 0 });
        const normalize = value => String(value || "").replace(/ \(Jev\)/, " with Jev").toLowerCase();
        if (view === "step" || prompt.flow?.eventItems?.length) {
          const timeline = chronologicalStages(prompt,group.children);
          if (view === "step") {
            const flow = prompt.flow || summary(prompt), lastAnswer = (prompt.details || []).filter(detail => detail.type === "answer" && detail.text).pop();
            // CLI logs can start with tools and only record Thinking later; no response
            // metadata identifies that initial model turn. Keep those calls together,
            // without inventing a separate model turn for each tool.
            const firstRound = timeline.findIndex(node => node.kind === "note" || node.kind === "model");
            const firstTool = timeline.findIndex(node => node.kind === "tool" && !/^(?:verification|review)$/i.test(node.title || ""));
            if (prompt.provider !== "codex" && firstTool >= 0 && firstRound >= 0 && firstTool < firstRound && timeline[firstRound].kind === "note") {
              timeline.splice(firstTool, 0, { kind: "model", title: "Inferred model processing",
                label: "Inferred from tool calls · response metadata not recorded", time: timeline[firstTool].time,
                detailIndices: [], noteEventIndices: [], state: "unknown" });
            }
            const answerPreview = lastAnswer?.text || flow.answerPreview;
            if (answerPreview && !timeline.some(node => node.detailIndex === (prompt.details || []).lastIndexOf(lastAnswer) || node.title === "Response")) timeline.push({ kind: "answer", title: prompt.operation === "Screenshot recognition" ? "Image recognition result" : "LLM response",
              label: (prompt.operation === "Screenshot recognition" ? recognitionText(answerPreview) : String(answerPreview)).replace(/\s+/g," ").slice(0,180), ...(lastAnswer ? { detailIndex: (prompt.details || []).lastIndexOf(lastAnswer) } : {}),
              time: prompt.end || prompt.time || 0, order: Number.MAX_SAFE_INTEGER, state: prompt.failed ? "failed" : "recorded" });
            return runRounds(prompt.provider === "codex" ? codexStepRounds(timeline) : timeline);
          }
          return timeline;
        }
        const main = stages(prompt).filter(node => node.kind === "prompt" || !group.children.some(item => normalize(item.operation) === normalize(node.title)));
        return main.concat(group.children.map(technical)).sort((a, b) => a.time - b.time);
      });
      const stepNodes = blocks[0] || [];
      const hiddenRoundRows = new Set(), noteRounds = [], noteRunByRow = new Map(), modelRunByRow = new Map(), detailRounds = new Map();
      const stepRuns = [], roundSources = [], thinkingParagraphs = new Map(), preparationRows = new Set(), leadingRoundToolRows = new Set();
      if (view === "step") {
        const requestRow = stepNodes.findIndex(node => node.kind === "request");
        const firstRoundRow = stepNodes.findIndex(node => node.kind === "model" || node.kind === "note" || node.kind === "tool");
        const preparationEnd = requestRow >= 0 ? requestRow : firstRoundRow >= 0 ? firstRoundRow - 1 : stepNodes.length - 1;
        const preparationStart = stepNodes.slice(0, preparationEnd + 1).findIndex(node =>
          node.kind === "jev" || node.kind === "vertex" || /^(?:Jev decision|Topic routing|Skill search|Screenshot recognition)/i.test(node.title || ""));
        if (preparationStart >= 0) {
          for (let row = preparationStart; row <= preparationEnd; row++) preparationRows.add(row);
          stepRuns.push({ side: "VERTEX", isModel: false, vertexRound: 0, startRow: preparationStart, rows: [...preparationRows] });
        }
        stepNodes.forEach((node, index) => {
          if (node.kind === "note") {
            const run = { side: modelName(node.prompt || prompts[selectedPrompt]?.prompt || {}), isModel: true,
              noteEventIndex: node.noteEventIndex, startRow: index, rows: [index] };
            roundSources.push({ row: index, run });
            noteRounds.push({ row: index, eventOrder: node.order, run });
            noteRunByRow.set(index, run);
          }
        });
        if (noteRounds.length && !stepNodes.slice(0, noteRounds[0].row).some(node => node.kind === "model" && !node.runCard)) {
          const first = noteRounds[0];
          let boundary = -1;
          for (let row = first.row - 1; row >= 0; row--) {
            if (stepNodes[row].kind === "request" || stepNodes[row].kind === "user_interjection") { boundary = row; break; }
          }
          for (let row = boundary + 1; row < first.row; row++) {
            if (stepNodes[row].kind !== "tool" || stepNodes[row].run || preparationRows.has(row)) continue;
            first.run.startRow = Math.min(first.run.startRow, row);
            first.run.rows.push(row);
            leadingRoundToolRows.add(row);
            detailRounds.set(stepNodes[row].detailIndex, first.run);
          }
        }
        stepNodes.forEach((node, index) => {
          if (node.kind !== "model") return;
          const relatedRounds = noteRounds.filter(note => (node.noteEventIndices || []).includes(note.eventOrder)).map(note => note.run);
          if (relatedRounds.length) {
            // Only notes linked to this response can replace its visible processing card.
            // A previous Thinking is not a fallback for later metadata-only/tool rounds.
            hiddenRoundRows.add(index);
            const run = relatedRounds[relatedRounds.length - 1];
            modelRunByRow.set(index, run);
            (node.detailIndices || []).forEach(detailIndex => detailRounds.set(detailIndex, run));
          } else {
            const run = { side: modelName(node.prompt || prompts[selectedPrompt]?.prompt || {}), isModel: true,
              startRow: index, rows: [index] };
            modelRunByRow.set(index, run);
            roundSources.push({ row: index, run });
            (node.detailIndices || []).forEach(detailIndex => detailRounds.set(detailIndex, run));
          }
          // Some providers log response metadata only after their tool calls complete.
          // Attach first-round tools from this request to that round card so they render below it.
          if (!node.runCard && !relatedRounds.length && !stepNodes.slice(0, index).some(item => item.kind === "model" && !item.runCard || item.kind === "note")) {
            let requestBoundary = -1;
            for (let row = index - 1; row >= 0; row--) {
              if (stepNodes[row].kind === "request" || stepNodes[row].kind === "user_interjection") { requestBoundary = row; break; }
            }
            const precedingTools = [];
            for (let row = requestBoundary + 1; row < index; row++) {
              if (stepNodes[row].kind === "tool" && !stepNodes[row].run && !preparationRows.has(row)) precedingTools.push(row);
            }
            if (precedingTools.length) {
              const run = modelRunByRow.get(index);
              run.startRow = precedingTools[0];
              run.rows.push(...precedingTools);
              precedingTools.forEach(row => leadingRoundToolRows.add(row));
              precedingTools.forEach(row => detailRounds.set(stepNodes[row].detailIndex, run));
            }
          }
        });
        roundSources.sort((a, b) => a.row - b.row).forEach((source, index) => {
          source.run.round = index;
          stepRuns.push(source.run);
        });
        let activeThinkingRound = null, closingRun = null;
        stepNodes.forEach((node, index) => {
          if (preparationRows.has(index) || leadingRoundToolRows.has(index)) return;
          const closingStage = /^Provider usage \(cli_run\)$/.test(node.title || "")
            || node.kind === "tool" && /^verification$/i.test(node.title || "")
            || /^Change verification (?:with Jev|\(Jev\))$/i.test(node.title || "");
          if (closingStage) {
            if (!closingRun) {
              closingRun = { side: "VERTEX", isModel: false, startRow: index, rows: [] };
              stepRuns.push(closingRun);
            }
            closingRun.rows.push(index);
            activeThinkingRound = null;
            return;
          }
          closingRun = null;
          if (node.kind === "tool") {
            const operation = String(node.title || "");
            if (/^review$/i.test(operation)) {
              stepRuns.push({ side: "User", isModel: false, startRow: index, rows: [index] });
              return;
            }
            const run = activeThinkingRound || detailRounds.get(node.detailIndex);
            if (run) run.rows.push(index);
            else stepRuns.push({ side: node.title || "Operation", isModel: false, startRow: index, rows: [index] });
          } else if (node.kind === "note") {
            activeThinkingRound = noteRunByRow.get(index) || null;
          } else if (node.kind === "model") {
            activeThinkingRound = modelRunByRow.get(index) || null;
          } else if (node.kind === "request" || node.kind === "user_interjection") {
            activeThinkingRound = null;
            const isUser = node.kind === "user_interjection";
            stepRuns.push({ side: isUser ? "User" : modelName(node.prompt || prompts[selectedPrompt]?.prompt || {}),
              isModel: !isUser, startRow: index, rows: [index] });
          } else if (node.kind === "answer" || node.title === "Response") {
            const run = detailRounds.get(node.detailIndex) || activeThinkingRound;
            if (run) run.rows.push(index);
            else stepRuns.push({ side: modelName(node.prompt || prompts[selectedPrompt]?.prompt || {}),
              isModel: true, startRow: index, rows: [index] });
          } else if (node.kind !== "note") {
            const isUser = node.kind === "user" || node.kind === "user_interjection" || node.kind === "screenshot";
            const isModel = node.kind === "answer" || node.title === "Response";
            const userRun = node.kind === "screenshot" && stepRuns.find(run =>
              run.side === "User" && run.rows[run.rows.length - 1] === index - 1);
            if (userRun) userRun.rows.push(index);
            else stepRuns.push({ side: isUser ? "User" : isModel ? modelName(node.prompt || prompts[selectedPrompt]?.prompt || {}) : node.title || "Operation",
              isModel, startRow: index, rows: [index] });
          }
        });
        stepRuns.sort((a, b) => a.startRow - b.startRow);
        // Cost belongs to the recorded model response, never to the CLI run aggregate.
        for (const [row, run] of modelRunByRow) {
          const model = stepNodes[row].model || {}, usage = model.usage || {};
          const reported = model.usageScope !== "cli_turn" && Number.isFinite(usage.cost_usd) && usage.cost_usd >= 0;
          const estimated = model.usageScope !== "cli_turn" && !reported && Number.isFinite(usage.estimated_cost_usd) && usage.estimated_cost_usd >= 0;
          (run.costs ||= []).push(reported ? { value: usage.cost_usd, estimated: false }
            : estimated ? { value: usage.estimated_cost_usd, estimated: true } : null);
        }
        for (let index = 0; index < stepRuns.length - 1;) {
          const run = stepRuns[index], next = stepRuns[index + 1];
          const row = run.rows[0], nextRow = next.rows[0];
          if ((run.rows.length === 1 || next.rows.length === 1) && stepNodes[row]?.kind === "note"
            && stepNodes[nextRow]?.kind === "note" && run.side === next.side
            && stepNodes.slice(row + 1, nextRow).every(node => node.kind === "note")) {
            const paragraphs = [...(thinkingParagraphs.get(row) || [stepNodes[row].preview]),
              ...(thinkingParagraphs.get(nextRow) || [stepNodes[nextRow].preview])].filter(Boolean);
            run.costs = [...(run.costs || []), ...(next.costs || [])];
            thinkingParagraphs.set(row, paragraphs);
            hiddenRoundRows.add(nextRow);
            run.rows.push(...next.rows.slice(1));
            stepRuns.splice(index + 1, 1);
          } else index++;
        }
        let visibleRound = 1;
        stepRuns.forEach(run => { if (run.round != null && !stepNodes[run.rows[0]]?.runCard) run.round = visibleRound++; });
        // This is a visual group, not evidence that the provider made a single request.
        // Keep boundaries at every Thinking, response, non-Edit operation or other stage.
        const editRun = run => {
          const header = stepNodes[run.rows[0]];
          return !!run.editRounds || run.round != null && header?.kind === "model" && header.state !== "unknown" && !(header.noteEventIndices || []).length
            && !(header.detailIndices || []).some(index => shown[0]?.prompt.details?.[index]?.type === "answer")
            && run.rows.length > 1 && run.rows.every((row, index) => row === run.rows[0] + index
              && (index === 0 || stepNodes[row]?.kind === "tool" && stepNodes[row].title === "Edit"));
        };
        for (let index = 0; index < stepRuns.length - 1;) {
          const run = stepRuns[index], next = stepRuns[index + 1];
          if (!editRun(run) || !editRun(next) || run.side !== next.side
            || next.rows[0] !== run.rows[run.rows.length - 1] + 1) { index++; continue; }
          const header = stepNodes[run.rows[0]], nextHeader = stepNodes[next.rows[0]];
          if (!run.editRounds) run.editRounds = [{ round: run.round, metadata: header.model }];
          run.editRounds.push({ round: next.round, metadata: nextHeader.model });
          run.costs = [...(run.costs || []), ...(next.costs || [])];
          run.editDetailIndices = [...(run.editDetailIndices || header.detailIndices || []), ...(nextHeader.detailIndices || [])];
          hiddenRoundRows.add(next.rows[0]);
          run.rows.push(...next.rows.slice(1));
          stepRuns.splice(index + 1, 1);
        }
        for (const run of stepRuns) {
          if (!stepNodes[run.rows[0]]?.inferredEdit) continue;
          run.editRounds = [{ round: run.round, inferred: true }];
          run.editDetailIndices = run.rows.slice(1).map(row => stepNodes[row].detailIndex);
        }
      }
      if (view === "step") for (const run of stepRuns) {
        if (run.round == null) continue;
        const details = shown[0]?.prompt.details || [];
        const tools = run.rows.map(row => stepNodes[row]).filter(node => node?.kind === "tool");
        // List reports deliberately omit details; numeric measurements travel on the tool node.
        const result = node => node.resultBytes !== undefined || node.changeCounts ? node
          : details.find(detail => detail.type === "tool result" && detail.tool_id && detail.tool_id === node.toolId);
        const reads = tools, edits = tools.filter(node => node.title === "Edit" || node.title === "Write");
        const parts = [], costs = run.costs || [], known = costs.filter(Boolean);
        if (known.length) parts.push((known.some(cost => cost.estimated) ? "Cost ≈ $" : "Cost $")
          + known.reduce((sum, cost) => sum + cost.value, 0).toLocaleString("en-US", { maximumFractionDigits: 8, useGrouping: false })
          + (known.length < costs.length ? " (partial)" : ""));
        if (reads.length) {
          const measured = reads.map(result).filter(item => Number.isSafeInteger(item?.resultBytes) && item.resultBytes >= 0);
          if (measured.length) parts.push("Results: " + (measured.reduce((sum, item) => sum + item.resultBytes, 0) / 1024).toFixed(1) + " KiB (" + measured.length + "/" + reads.length + ")");
        }
        if (edits.length) {
          const measured = edits.map(result).filter(item => Number.isSafeInteger(item?.changeCounts?.added) && Number.isSafeInteger(item?.changeCounts?.removed));
          const bytes = measured.filter(item => Number.isSafeInteger(item.changeCounts.addedBytes) && Number.isSafeInteger(item.changeCounts.removedBytes));
          parts.push(measured.length ? "Code: +" + measured.reduce((sum, item) => sum + item.changeCounts.added, 0).toLocaleString()
            + " / −" + measured.reduce((sum, item) => sum + item.changeCounts.removed, 0).toLocaleString() + " chars (" + measured.length + "/" + edits.length + ")"
            + (bytes.length ? " · +" + bytes.reduce((sum, item) => sum + item.changeCounts.addedBytes, 0).toLocaleString()
              + " / −" + bytes.reduce((sum, item) => sum + item.changeCounts.removedBytes, 0).toLocaleString() + " B (" + bytes.length + "/" + edits.length + ")" : "") : "Code unavailable");
        }
        run.summary = parts.join(" · ");
      }
      const stepPositions = new Map();
      // A preview span wraps at ~42 characters and is clamped by CSS (.flow-step-preview: 5 lines, .model: 7).
      const previewLines = (text, clamp) => Math.min(clamp, String(text).split("\n")
        .reduce((count, line) => count + Math.max(1, Math.ceil(line.length / 42)), 0));
      const stepHeight = (node, nodeRow, containing) => {
        const row = nodeRow === undefined ? stepNodes.indexOf(node) : nodeRow, paragraphs = thinkingParagraphs.get(row);
        const run = stepRuns.find(item => item.rows[0] === row);
        const summaryHeight = run?.summary ? 42 + 14 * Math.ceil(run.summary.length / 36) : 75;
        if (paragraphs) return Math.max(summaryHeight, 75, 34 + paragraphs.reduce((height, text) => height + 14 * Math.ceil(text.length / 42) + 8, 0) + (run?.summary ? 14 * Math.ceil(run.summary.length / 36) : 0));
        if (node.toolCommand) return Math.max(124, 44 + node.toolCommand.split("\\n").reduce((height, line) => height + 14 * Math.ceil(line.length / 34), 0));
        // The card also draws preview text; without counting it the fixed height cuts the last lines in half.
        const toolCount = node.kind === "model"
          ? node.toolCount || (containing && row === containing.rows[0] ? containing.rows.filter(toolRow => stepNodes[toolRow]?.kind === "tool").length : 0)
          : 0;
        let preview = 0;
        if (node.usagePreview?.length) preview += 14 * previewLines(node.usagePreview.join("\n"), 5) + 8;
        if (node.preview && !toolCount && (node.kind === "model" || node.kind === "answer" || node.kind === "request"
          || node.kind === "user" || node.kind === "user_interjection" || node.title === "Response"))
          preview += 14 * previewLines(node.preview, node.kind === "model" ? 7 : 5) + 8;
        return Math.max(summaryHeight, node.metrics ? 100 : 75,
          preview ? 34 + preview + (node.metrics ? 24 : 0) + (run?.summary ? 14 * Math.ceil(run.summary.length / 36) : 0) : 0);
      };
      stepRuns.forEach((run, column) => {
        let y = run.vertexRound === 0 ? 151 : 52;
        run.rows.forEach(row => {
          stepPositions.set(row, { column, y, side: run.side });
          y += stepHeight(blocks[0][row], row, run) + 24;
        });
        run.bottom = y;
      });
      const stepBottom = Math.max(299, ...stepRuns.map(run => run.bottom));
      let width = view === "step" ? Math.max(1236, stepRuns.length * 280 + 36) : Math.max(1, shown.length) * 280 + 24;
      const maxBlockTokens = Math.max(1, ...blocks.flat().filter(node => node.kind === "included" || node.kind === "excluded")
        .map(node => Number(node.estimatedTokens || 0)));
      const nodeHeight = node => view === "context" && node.kind === "section" ? 40 : view === "context" && (node.kind === "included" || node.kind === "excluded")
        ? 52 + Math.round(108 * Math.sqrt(Number(node.estimatedTokens || 0) / maxBlockTokens))
        : view === "steps" && node.usagePreview?.length ? Math.min(150, 50 + node.usagePreview.length * 22)
          : view === "steps" && node.kind === "note" ? 150
          : view === "steps" && node.kind === "prompt" ? 92
            : view === "steps" && node.kind === "tool" ? (node.operationDiff ? 92 : node.toolCommand ? Math.max(124, 44 + node.toolCommand.split("\\n").reduce((height, line) => height + 14 * Math.ceil(line.length / 34), 0)) : node.operationPreview ? 88 : 60) + (node.metrics ? 24 : 0)
              : view === "steps" && node.kind === "model" ? 132
                : view === "steps" && (node.kind === "screenshot" || node.preview && (node.kind === "request" || node.kind === "user" || node.kind === "user_interjection" || node.title === "Response")) ? 92 : 72;
      // What one frame of the steps view holds: the calls after one assistant text, or those of one report run.
      const frameOf = node => String(node.noteEventIndex) + (node.run ? ":" + node.run.id : "");
      let height = view === "step" ? Math.max(340, stepBottom + 30) : Math.max(672, ...blocks.map(items => (view==="context"?242:88) + items.reduce((sum, node, row) => sum + nodeHeight(node) + 24 + (view === "steps" && node.kind === "tool" && (items[row - 1]?.kind !== "note" || node.run) && (items[row - 1]?.kind !== "tool" || frameOf(items[row - 1]) !== frameOf(node)) ? 32 : 0), 0)));
      const surface = color("--vscode-editorWidget-background"), border = color("--vscode-panel-border");
      const contextMaximum = Math.max(1,...visiblePrompts.map(({group})=>{const c=group.prompt.flow?.contextComposition;return c ? c.systemBytes+c.messageBytes+c.toolBytes : 0;}));
      // Content view: one horizontal row per prompt; every document in the request is a clickable card.
      // Files open the object/file, messages open their recorded details. Same document = same colour in every row.
      if (view === "context") {
        const kb = value => value < 1024 ? Math.round(value).toLocaleString() + " B" : (value / 1024).toLocaleString(undefined,{maximumFractionDigits:1}) + " KB";
        const palette = ["#4e79a7","#f28e2b","#76b7b2","#edc948","#b07aa1","#ff9da7","#9c755f","#86bcb6","#a0cbe8","#d4a66a","#8cd17d","#d37295"];
        const hash = text => { let h = 2166136261; for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
        const base = name => String(name).split(/[\\/]/).filter(Boolean).slice(-1)[0] || String(name);
        const LEFT = 16, ROW_GAP = 6;
        const rows = shown.map((group, index) => {
          const prompt = group.prompt, c = prompt.flow?.contextComposition, r = prompt.flow?.contextReduction, cards = [];
          if (c) {
            const LABELS = { host: "Environment and host rules", code: "Code Agent", build: "Build rules", agent: "VERTEX agent", workspace: "Current workspace", rules: "Project rules", logs: "VERTEX log context", tabs: "Open editor tabs", tool_schemas: "Tool definitions", other: "Unclassified request text" };
            const calls = Array.isArray(prompt.toolDefinitionCalls) ? prompt.toolDefinitionCalls : [];
            // Show the definitions of the call that carried tools last (Jev narrows them per stage), not the first call's.
            const working = calls.filter(call => call.count > 0).slice(-1)[0];
            const sys = (Array.isArray(c.systemParts) && c.systemParts.length ? c.systemParts : [{ key: "system", bytes: c.systemBytes }])
              .map(part => part.key === "tool_schemas" && working ? { ...part, bytes: working.bytes + working.schemaBytes } : part);
            sys.forEach(part => cards.push({ group: "system", systemKey: part.key, key: "sys:" + part.key + ":" + (part.path || ""), kind: "system", name: part.path ? base(part.path) : LABELS[part.key] || (part.key === "system" ? "System Context" : part.key), sub: part.path ? "project rules" : "system", full: part.path, bytes: part.bytes, accent: color(colors.vertex), object: part.path ? { path: part.path, kind: "file" } : null }));
            const messages = (r?.blocks || []).filter(b => b.included);
            // Block estimates are characters/4, the other cards are bytes: scale the blocks to the measured message bytes.
            const estimated = messages.reduce((sum, b) => sum + Number(b.estimatedTokens || 0) * 4, 0), scale = estimated && c.messageBytes ? c.messageBytes / estimated : 1;
            if (messages.length) messages.forEach((b, i) => cards.push({ group: "conversation", key: "msg:" + (b.sourcePromptNumber || "") + ":" + b.role + ":" + i, kind: "message", name: (b.role === "user" ? "Question" : "Answer") + (b.sourcePromptNumber ? " · prompt " + b.sourcePromptNumber : ""), sub: String(b.preview || "").replace(/\s+/g, " ").slice(0, 90), bytes: Math.round(Number(b.estimatedTokens || 0) * 4 * scale), accent: color(colors.answer), block: b }));
            else if (c.messageBytes) cards.push({ group: "conversation", key: "qa", kind: "message", name: "Questions and answers", sub: "conversation history", bytes: c.messageBytes, accent: color(colors.answer) });
            const merged = new Map();
            (c.files || []).forEach(f => { const k = "file:" + (f.path || f.name); const m = merged.get(k); if (m) { m.bytes += f.bytes; m.reads++; } else merged.set(k, { group: "tools", key: k, kind: "file", name: base(f.name), full: f.path || f.name, sub: [f.object_type, f.tool, f.current ? "this prompt" : ""].filter(Boolean).join(" · ") || "tool result", bytes: f.bytes, reads: 1, accent: palette[hash(f.path || f.name) % palette.length], toolId: f.tool_id || "",
              // A card named after its tool carries no object: offering to open an object of that name opens nothing.
              object: f.path || /^[a-z]:[\\/]|^[\\/]/i.test(String(f.name)) ? { path: f.path || f.name, kind: "file" } : f.object_name ? { object_name: f.object_name, ...(f.object_type ? { object_type: f.object_type } : {}) } : null }); });
            [...merged.values()].sort((a, b) => b.bytes - a.bytes).forEach(card => cards.push(card));
            const saved = r && !r.skill ? Number(r.estimatedSavedTokens || 0) * 4 : 0;
            const left = (r?.blocks || []).filter(b => !b.included);
            if (saved) cards.push({ group: "conversation", key: "omitted", kind: "omitted", name: "Left out", sub: "history not sent (topic selection)", bytes: saved,
              full: "Left out · history not sent" + (left.length ? ":\n" + left.map(b => (b.role === "user" ? "Question" : "Answer") + (b.sourcePromptNumber ? " · prompt " + b.sourcePromptNumber : "") + (b.reason ? " · " + b.reason : "") + " · ≈" + Number(b.estimatedTokens || 0).toLocaleString() + " tokens").join("\n") : "") });
          }
          const order = { system: 0, conversation: 1, tools: 2 };
          cards.sort((x, y) => order[x.group] - order[y.group] || (x.kind === "omitted") - (y.kind === "omitted"));
          return { prompt, reduction: r, number: shownEntries[index].index + 1, cards: cards.filter(card => card.bytes > 0), sent: c ? c.systemBytes + c.messageBytes + c.toolBytes : 0 };
        });
        const seenIn = new Map(); rows.forEach(row => row.cards.forEach(card => { if (card.kind === "file") (seenIn.get(card.key) || seenIn.set(card.key, []).get(card.key)).push(row.number); }));
        const avail = Math.max(900, viewport.clientWidth / Math.max(zoom, .1) - LEFT * 2 - 40);
        const CARD_GAP = 3, MIN_CARD = 8;
        const scaleFor = list => Math.min(...list.map(row => { const total = row.cards.reduce((n, card) => n + card.bytes, 0);
          return total ? Math.max(1, avail - row.cards.length * CARD_GAP - 2) / total : Infinity; }).concat(avail));
        // A minimum card width would inflate many small results and distort the group shares:
        // merge cards too small to draw into one "N small items" card per group, so widths stay byte-proportional.
        const draft = scaleFor(rows);
        rows.forEach(row => {
          const kept = [], small = new Map();
          row.cards.forEach(card => { if (card.kind === "omitted" || draft * card.bytes >= MIN_CARD) kept.push(card);
            else { const s = small.get(card.group) || small.set(card.group, []).get(card.group); s.push(card); } });
          small.forEach((items, groupName) => {
            if (items.length === 1) { kept.push(items[0]); return; }
            const bytes = items.reduce((n, card) => n + card.bytes, 0);
            kept.push({ group: groupName, key: "small:" + groupName, kind: "small", name: items.length + " small items", full: items.length + " small items:\n" + items.map(card => (card.full || card.name) + " · " + kb(card.bytes)).join("\n"), sub: "", bytes, accent: items[0].accent });
          });
          const order = { system: 0, conversation: 1, tools: 2 };
          row.cards = kept.sort((x, y) => order[x.group] - order[y.group] || (x.kind === "omitted") - (y.kind === "omitted") || (x.kind === "small") - (y.kind === "small"));
        });
        // Gaps are pixels, not bytes: reserve them first so every row uses one byte scale.
        const pxPerByte = scaleFor(rows);
        if (!doc.getElementById("flow-cards-style")) { const style = doc.createElement("style"); style.id = "flow-cards-style";
          style.textContent = `
.flow-cards-row{position:absolute;left:${LEFT}px;right:${LEFT}px;box-sizing:border-box;padding:4px 8px 6px 10px;border-left:3px solid var(--row-accent);background:var(--vscode-editorWidget-background);border-radius:0 4px 4px 0}
.flow-cards-head{display:flex;gap:10px;align-items:baseline;margin-bottom:4px;font-size:.85em;white-space:nowrap;overflow:hidden}
.flow-cards-head strong{color:var(--row-accent)}.flow-cards-head .q{overflow:hidden;text-overflow:ellipsis;color:var(--vscode-editor-foreground)}
.flow-cards-head .total{margin-left:auto;color:var(--vscode-descriptionForeground)}
.flow-cards-list{display:flex;flex-wrap:nowrap;gap:3px}
.flow-card{all:unset;box-sizing:border-box;height:24px;padding:0 6px;border-radius:3px;cursor:pointer;overflow:hidden;display:flex;align-items:center;
 background:color-mix(in srgb,var(--card) 70%,var(--vscode-editor-background));transition:filter .1s,opacity .1s}
.flow-card:hover,.flow-card:focus-visible{filter:brightness(1.25);outline:1px solid var(--vscode-focusBorder)}
.flow-card b{font-size:.75em;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff}
.flow-card.tiny{padding:0}
.flow-card.omitted{background:transparent;border:1px dashed var(--vscode-descriptionForeground)}.flow-card.omitted b{color:var(--vscode-descriptionForeground)}
.flow-cards-legend{position:absolute;left:${LEFT}px;right:${LEFT}px;display:flex;flex-wrap:wrap;gap:14px;font-size:.8em;color:var(--vscode-descriptionForeground)}
.flow-cards-legend span,.flow-cards-head .parts span{display:inline-flex;align-items:center;gap:4px}
.flow-cards-head .parts{display:flex;gap:10px;color:var(--vscode-descriptionForeground);flex:0 0 auto}
.flow-cards-swatch{display:inline-block;width:10px;height:10px;border-radius:2px}.flow-cards-swatch.dashed{border:1px dashed var(--vscode-descriptionForeground);box-sizing:border-box}
.flow-cards-focus .flow-card:not(.hit){opacity:.3}.flow-card.hit{outline:2px solid #fff}`;
          doc.head.appendChild(style); }
        const groupColor = { system: color(colors.vertex), conversation: color(colors.answer), tools: color(colors.tool) };
        const GROUP_NAMES = { system: "System context", conversation: "Questions and answers", tools: "Tool results" };
        const swatch = (fill, dashed) => { const node = make("i", "flow-cards-swatch"); if (dashed) node.classList.add("dashed"); else node.style.background = fill; return node; };
        const legend = make("div", "flow-cards-legend"); legend.style.top = "8px";
        Object.keys(GROUP_NAMES).forEach(key => { const item = make("span"); item.append(swatch(groupColor[key]), doc.createTextNode(GROUP_NAMES[key])); legend.appendChild(item); });
        const leftItem = make("span"); leftItem.append(swatch("", true), doc.createTextNode("Left out (not sent)")); legend.appendChild(leftItem);
        legend.appendChild(make("span", "muted", "Width = bytes sent · click any card to open it"));
        world.appendChild(legend);
        let y = 36;
        rows.forEach(row => {
          const topicNumber = Number(row.prompt.topic?.id?.slice(6)) || 0;
          const box = make("section", "flow-cards-row"); box.style.top = y + "px"; box.style.setProperty("--row-accent", color("--vscode-charts-" + ["blue", "green", "orange", "purple", "red", "yellow"][topicNumber % 6]));
          const head = make("div", "flow-cards-head");
          const parts = make("span", "parts");
          Object.keys(GROUP_NAMES).forEach(key => { const bytes = row.cards.filter(card => card.group === key && card.kind !== "omitted").reduce((n, card) => n + card.bytes, 0);
            if (!bytes) return; const item = make("span"); item.title = GROUP_NAMES[key]; item.append(swatch(groupColor[key]), doc.createTextNode((key === "system" ? "System " : key === "conversation" ? "Q&A " : "Tools ") + kb(bytes))); parts.appendChild(item); });
          head.append(make("strong", "", "Prompt " + row.number), make("span", "q", String(row.prompt.text || row.prompt.operation || "Question not logged").replace(/\s+/g, " ").slice(0, 200)),
            parts, make("span", "total", row.sent ? kb(row.sent) : "no breakdown in this log"));
          const list = make("div", "flow-cards-list");
          row.cards.forEach(card => {
            const el = make("button", "flow-card " + card.kind); el.type = "button"; el.dataset.key = card.key;
            el.style.setProperty("--card", card.kind === "omitted" ? "var(--vscode-descriptionForeground)" : groupColor[card.group]);
            const cardWidth = Math.max(2, pxPerByte * card.bytes); el.style.width = cardWidth.toFixed(2) + "px"; el.style.flex = "0 0 auto";
            // Small cards carry no text at all: name, size and actions live in the hover and the click.
            if (cardWidth >= 48) el.appendChild(make("b", "", card.name)); else el.classList.add("tiny");
            el.setAttribute("aria-label", (card.full || card.name) + ", " + kb(card.bytes));
            const where = seenIn.get(card.key) || [];
            el.title = (card.full || card.name) + "\nSize: " + kb(card.bytes) + " (" + Math.round(card.bytes).toLocaleString() + " bytes, ≈" + Math.ceil(card.bytes / 4).toLocaleString() + " tokens)" + (row.sent && card.kind !== "omitted" ? " · " + (100 * card.bytes / row.sent).toFixed(1) + "%" : card.kind === "omitted" ? " · not sent" : "")
              + (card.reads > 1 ? " · read " + card.reads + "×" : "") + (where.length > 1 ? "\nIn prompts: " + where.join(", ") : "") + "\nClick to open";
            const sizeNote = kb(card.bytes) + (row.sent ? " · " + (100 * card.bytes / row.sent).toFixed(1) + "% of what prompt " + row.number + " sent" : "");
            if (card.kind === "file") el.onclick = () => choose(row.prompt, { kind: "file", title: card.name, label: (card.full || card.name) + " · " + sizeNote + (card.reads > 1 ? " · read " + card.reads + "×" : ""),
              filePath: card.object?.path || "", objectName: card.object?.object_name || "",
              toolId: card.toolId || "", promptKey: row.prompt.key,
              open: card.object && options.openObject ? () => options.openObject(card.object) : null, state: "recorded" }, el);
            else if (card.kind === "message") el.onclick = () => {
              const source = sourcePromptOf(row, card.block);
              const node = { kind: card.block?.role === "user" ? "prompt" : "answer", title: card.name, label: "Sent in prompt " + row.number + " as context · " + sizeNote,
                preview: card.block?.preview, estimatedTokens: Math.ceil(card.bytes / 4), contextCard: true, state: "recorded" };
              if (source) choose(source, node, el);
              else choose(row.prompt, { ...node, kind: "included", label: node.label + "\nThe full text of this message was not found in this log; only the recorded preview is available:\n" + String(card.block?.preview || "") }, el);
            };
            else if (card.kind === "system") el.onclick = () => choose(row.prompt, { kind: "system", systemKey: card.systemKey || "system", title: card.name,
              label: (card.full || card.name) + " · " + sizeNote, systemPath: card.object?.path || "", toolDefinitionCalls: card.systemKey === "tool_schemas" ? row.prompt.toolDefinitionCalls || [] : undefined, open: card.object && options.openObject ? () => options.openObject(card.object) : null, estimatedTokens: Math.ceil(card.bytes / 4), state: "recorded" }, el);
            else if (card.kind === "small" || card.kind === "omitted") el.onclick = () => choose(row.prompt, { kind: "included", title: card.name, label: card.full || card.name, state: "recorded" }, el);
            list.appendChild(el);
          });
          box.append(head, list); world.appendChild(box);
          const perLine = Math.max(1, Math.floor((Math.max(1000, viewport.clientWidth / Math.max(zoom, .1)) - LEFT * 2 - 30) / 190));
          y += 30 + 27 + 4 + ROW_GAP;
        });
        const hover = event => { const key = event.target?.closest?.(".flow-card")?.dataset.key; world.classList.toggle("flow-cards-focus", !!key && key !== "omitted"); world.querySelectorAll(".flow-card").forEach(node => node.classList.toggle("hit", !!key && node.dataset.key === key)); };
        world.onmouseover = hover; world.onmouseleave = () => hover({ target: null });
        width = Math.max(1000, viewport.clientWidth / Math.max(zoom, .1) - 4); height = y + 20;
      } else
      shown.forEach((group, index) => {
        const prompt = group.prompt;
        const actualUsage = groupUsage(group);
        const recordedStages = blocks[index];
        const stepWidth = 280;
        const x = view === "step" ? 16 : 16 + index * 280;
        const laneWidth = view === "step" ? Math.max(1200, stepRuns.length * stepWidth) : 260;
        plane(x, 12, laneWidth, height - 28, surface, 1);
        const topicNumber = Number(prompt.topic?.id?.slice(6)) || 0;
        const topicAccent = color("--vscode-charts-" + ["blue", "green", "orange", "purple", "red", "yellow"][topicNumber % 6]);
        plane(x, 12, laneWidth, 3, topicAccent, 1);
        const lane = make("div", "flow-lane" + (view === "step" ? " flow-step-lane" : "")); lane.style.left = x + "px"; lane.style.width = laneWidth + "px"; lane.style.height = height - 16 + "px";
        const heading = make("div", "flow-lane-heading");
        const promptNumber=shownEntries[index].index+1;
        const request = "Prompt " + promptNumber;
        const question = String(prompt.text || prompt.operation || "Question not logged").replace(/\s+/g, " ").slice(0, 120);
        const title = make("strong"); title.style.color = topicAccent; title.title = String(prompt.text || prompt.operation || "Question not logged");
        title.append(make("span", "flow-prompt-index", request + ":"), make("span", "flow-prompt-question", " " + question)); heading.appendChild(title);
        lane.appendChild(heading);
        if (view === "context") {
          const composition = prompt.flow?.contextComposition;
          const kb = value => (value / 1024).toLocaleString(undefined,{maximumFractionDigits:1}) + " KB";
          if (!composition) {
            const missing = make("div", "flow-node", "Context breakdown unavailable in this log");
            Object.assign(missing.style,{top:"58px",left:"10px"}); lane.appendChild(missing);
          } else {
            const chartTop=70, chartHeight=height-120;
            let top=chartTop;
            for (const [label, amount, variable] of [["System Context",composition.systemBytes,colors.vertex],["Questions and answers",composition.messageBytes,colors.answer],["Tool results",composition.toolBytes,colors.tool]]) {
              if (!amount) continue;
              const partHeight=chartHeight*amount/contextMaximum;
              const segment=make("div","flow-context-segment");
              Object.assign(segment.style,{position:"absolute",left:"10px",top:top+"px",width:"240px",height:partHeight+"px",boxSizing:"border-box",overflow:"hidden",border:"1px solid "+color(variable),background:color(variable),opacity:"0.8",color:"var(--vscode-editor-background)",padding:partHeight>=25?"4px":"0"});
              segment.title=label+" · "+kb(amount)+" · saved request, source may be sanitized";
              if(label === "Tool results" && composition.files?.length) {
                let offset=0;
                for(const file of [...composition.files].sort((a,b)=>b.bytes-a.bytes)) {
                  const fileHeight=partHeight*file.bytes/amount;
                  const tile=make("div","flow-context-file");
                  Object.assign(tile.style,{position:"absolute",left:"0",right:"0",top:offset+"px",height:fileHeight+"px",boxSizing:"border-box",border:"1px solid var(--vscode-panel-border)",overflow:"hidden"});
                  tile.title=file.name+" · "+kb(file.bytes)+" · "+(100*file.bytes/amount).toFixed(1)+"% of tool results";
                  if(fileHeight>=32) tile.textContent=file.name+" · "+kb(file.bytes)+" · "+(100*file.bytes/amount).toFixed(1)+"%";
                  segment.appendChild(tile);offset+=fileHeight;
                }
              } else if(partHeight>=25) segment.textContent=label+" · "+kb(amount);
              lane.appendChild(segment); top+=partHeight;
            }
            const scale=make("span","flow-context-scale",kb(contextMaximum));
            Object.assign(scale.style,{position:"absolute",top:"44px",right:"10px"});lane.appendChild(scale);
            const zero=make("span","flow-context-scale","0 KB");
            Object.assign(zero.style,{position:"absolute",top:(chartTop+chartHeight+4)+"px",right:"10px"});lane.appendChild(zero);
          }
          world.appendChild(lane);
          return;
        }
        if (view === "step") stepRuns.forEach((run, column) => {
          if (run.vertexRound !== 0) return;
          const left = 10 + column * stepWidth, accent = color(colors.vertex);
          plane(x + left, 52, 260, 75, accent, .12);
          plane(x + left, 52, 3, 75, accent, 1);
          const roundCard = make("div", "flow-node ready vertex flow-step-node");
          Object.assign(roundCard.style, { top: "52px", left: left + "px", height: "75px" });
          roundCard.style.setProperty("--flow-accent", accent);
          roundCard.appendChild(make("strong", "", "VERTEX · Round 0"));
          // Sum only the preparation cards' own usage, never the chat or CLI aggregate.
          const services = [...new Set(run.rows.map(row => stepNodes[row]?.prompt).filter(item => item && item !== prompt))];
          const serviceUsage = ["model", "jev"].map(kind => groupUsage({ children: services }, kind));
          const recorded = serviceUsage.filter(usage => usage.costReported);
          if (recorded.length) {
            const cost = recorded.reduce((sum, usage) => sum + usage.cost, 0);
            const text = (recorded.some(usage => usage.costEstimated) ? "Cost ≈ $" : "Cost $")
              + cost.toLocaleString("en-US", { maximumFractionDigits: 8, useGrouping: false })
              + (serviceUsage.some(usage => usage.costMissing) || services.some(item => Number(item.usage?.costMissing || 0) > 0) ? " (partial)" : "");
            roundCard.appendChild(make("small", "flow-usage", text));
            roundCard.title = text + " · Recorded preparation costs only.";
          }
          lane.appendChild(roundCard);
          const connection = make("div", "flow-connection");
          connection.setAttribute("aria-hidden", "true");
          Object.assign(connection.style, { position: "absolute", pointerEvents: "none", color: "var(--vscode-descriptionForeground)", background: "transparent",
            left: left + 130 + "px", top: "127px", height: "24px", borderLeft: "1px solid currentColor" });
          const arrow = make("span", "", "↓");
          Object.assign(arrow.style, { position: "absolute", bottom: "-2px", left: "-5px", background: "transparent" });
          connection.appendChild(arrow);
          lane.appendChild(connection);
        });
        if(view==="context"&&prompt.flow?.contextReduction){
          const reduction=prompt.flow.contextReduction;
          const questionCharacters=Number.isFinite(reduction.currentPromptCharacters)?reduction.currentPromptCharacters:String(prompt.text||"").length;
          const full=Math.ceil((Number(reduction.beforeCharacters||0)+questionCharacters)/4);
          const sent=Math.ceil((Number(reduction.afterCharacters||0)+questionCharacters)/4);
          const saved=Math.max(0,full-sent),percent=full?Math.round(100*saved/full):0;
          const gain=make("div","flow-lane-gain");
          const [spent,cost]=usageLines(actualUsage);
          gain.append(make("span","flow-spend",spent),make("span","flow-spend",cost),
            make("span","flow-spend",reduction.skill?"−"+(Number(reduction.beforeCharacters||0)?100:0)+"% previous history":"−"+percent+"% previous history"));
          const bar=make("div","flow-comparison-bar"),included=make("span","flow-bar-included"),excluded=make("span","flow-bar-excluded");
          included.style.width=(100-percent)+"%";excluded.style.width=percent+"%";bar.append(included,excluded);gain.appendChild(bar);lane.appendChild(gain);
        }
        if(view==="context"){
          let position=230, includedStart=null, excludedStart=null;
          recordedStages.forEach(node=>{if(node.kind==="section"&&node.sectionRole==="included")includedStart=position;
            if(node.kind==="section"&&node.sectionRole==="excluded")excludedStart=position;
            position+=nodeHeight(node)+24;});
          if(includedStart!==null&&excludedStart!==null){
            plane(x+8,includedStart-8,244,Math.max(0,excludedStart-includedStart-8),color("--vscode-charts-green"),.12);
            plane(x+8,excludedStart-8,244,Math.max(0,position-excludedStart-16),color("--vscode-charts-red"),.12);
          }
        }
        let cursorY = view==="context"?230:view === "step" ? 32 : 76;
        let thinkingGroup = null;
        const visibleStepRows = view === "step" ? stepRuns.flatMap(run => run.rows) : [];
        recordedStages.forEach((node, row) => {
          if (view === "step" && hiddenRoundRows.has(row)) return;
          const topicIndex = Number(String(node.topicId || "").slice(6));
          const topicColor = Number.isFinite(topicIndex) && topicIndex > 0 ? "--vscode-charts-" + ["blue", "green", "orange", "purple", "red", "yellow"][topicIndex % 6] : null;
          if (view === "steps" && node.kind === "tool" && (!thinkingGroup || thinkingGroup.dataset.frame !== frameOf(node)) && (recordedStages[row - 1]?.kind !== "note" || node.run)) cursorY += 32;
          const stepView = view === "step";
          const y = stepView ? stepPositions.get(row).y : cursorY, accent = color(node.state === "failed" ? "--vscode-errorForeground" : node.state === "unknown" || node.state === "unverified" ? "--vscode-descriptionForeground" : stepView && node.kind === "request" ? colors.included : (view === "steps" || stepView) && (node.kind === "request" || node.kind === "user" || node.kind === "user_interjection" || node.kind === "model") ? colors.request : (view === "steps" || stepView) && (node.kind === "answer" || node.title === "Response") ? colors.answer : view === "context" && (node.kind === "included" || node.kind === "excluded") ? colors[node.kind] : topicColor || colors[node.kind]);
          const isPrompt = node.kind === "prompt" && view === "steps";
          const stepPosition = stepView ? stepPositions.get(row) : null;
          const roundRun = stepView && stepPosition ? stepRuns[stepPosition.column] : null;
          const effectiveToolCount = roundRun?.editRounds && row === roundRun.rows[0]
            ? roundRun.rows.filter(toolRow => stepNodes[toolRow]?.kind === "tool").length
            : node.toolCount || (row === roundRun?.rows[0] ? roundRun.rows.filter(toolRow => stepNodes[toolRow]?.kind === "tool").length : 0);
          const compactRound = stepView && node.kind === "model" && effectiveToolCount > 0;
          const blockWidth = stepView ? 260 : 236, left = stepView ? 10 + stepPosition.column * stepWidth : 12, blockHeight = stepView ? stepHeight(node, row, roundRun) : nodeHeight(node);
          const stepY = stepView ? stepPosition.y : y;
          if (!stepView) cursorY += blockHeight + (view === "steps" && node.kind === "note" ? 8 : 24);
          if (view === "steps" && (node.kind === "note" || node.kind === "tool" || node.kind === "model")) {
            if (node.kind === "note" || !thinkingGroup || thinkingGroup.dataset.frame !== frameOf(node)) {
              thinkingGroup = make("div", "flow-thinking-group");
              thinkingGroup.dataset.frame = frameOf(node);
              thinkingGroup.style.top = (node.kind === "note" ? y - 8 : y - 28) + "px";
              if (node.kind === "tool") {
              const heading = make("button", "flow-thinking-heading", node.run ? node.run.title : node.notePreview || "LLM processing");
              heading.type = "button"; heading.title = node.run ? node.run.title + " · " + node.run.label + "\nOpen the recording" : node.notePreview || "Tool calls made during LLM processing";
                heading.onclick = node.run && options.openRecording ? () => options.openRecording(node.run.recording) : () => choose(node.prompt || prompt, node.noteEventIndex != null
                  ? { kind: "note", title: node.notePreview || "Assistant text", noteEventIndex: node.noteEventIndex } : node, heading);
                thinkingGroup.appendChild(heading);
              }
              lane.appendChild(thinkingGroup);
            }
            thinkingGroup.style.height = (cursorY - Number.parseFloat(thinkingGroup.style.top) - 12) + "px";
          } else thinkingGroup = null;
          if(node.kind==="section"){
            const section = make("div", "flow-section " + node.sectionRole);
            section.style.top = y + "px";
            section.style.setProperty("--flow-accent",color(node.sectionRole==="included"?"--vscode-charts-green":"--vscode-charts-red"));
            section.append(make("strong","",node.title),make("span","",node.label));
            lane.appendChild(section);
            return;
          }
          const visibleIndex = stepView ? visibleStepRows.indexOf(row) : row;
          const nextRow = stepView ? visibleStepRows[visibleIndex + 1] : row + 1;
          if (nextRow != null && nextRow < recordedStages.length) {
            if (stepView) {
              const nextPosition = stepPositions.get(nextRow);
              const entersRoundZero = nextPosition.column !== stepPosition.column && stepRuns[nextPosition.column]?.vertexRound === 0;
              const nextLeft = 10 + nextPosition.column * stepWidth, nextY = entersRoundZero ? 52 : nextPosition.y;
              const nextHeight = entersRoundZero ? 75 : stepHeight(recordedStages[nextRow], nextRow, stepRuns[nextPosition.column]);
              // DOM connectors survive the accessible/WebGL fallback and follow the world zoom.
              const connection = make("div", "flow-connection");
              connection.setAttribute("aria-hidden", "true");
              connection.title = "recorded order";
              Object.assign(connection.style, { position: "absolute", pointerEvents: "none", color: "var(--vscode-descriptionForeground)", background: "transparent" });
              if (nextPosition.column === stepPosition.column) {
                Object.assign(connection.style, { left: left + blockWidth / 2 + "px", top: stepY + blockHeight + "px", height: nextY - stepY - blockHeight + "px", borderLeft: "1px solid currentColor" });
                const arrow = make("span", "", "↓");
                Object.assign(arrow.style, { position: "absolute", bottom: "-2px", left: "-5px", background: "transparent" });
                connection.appendChild(arrow);
              } else {
                const fromY = stepY + blockHeight / 2, toY = nextY + nextHeight / 2;
                Object.assign(connection.style, { left: left + blockWidth + "px", top: Math.min(fromY, toY) + "px", width: "20px", height: Math.abs(fromY - toY) + "px" });
                const outgoing = make("span"), vertical = make("span"), incoming = make("span", "", "→");
                Object.assign(outgoing.style, { position: "absolute", left: "0", top: fromY - Math.min(fromY, toY) + "px", width: "10px", borderTop: "1px solid currentColor", background: "transparent" });
                Object.assign(vertical.style, { position: "absolute", left: "10px", top: "0", height: "100%", borderLeft: "1px solid currentColor", background: "transparent" });
                Object.assign(incoming.style, { position: "absolute", left: "9px", top: toY - Math.min(fromY, toY) - 9 + "px", width: nextLeft - left - blockWidth - 9 + "px", background: "transparent" });
                connection.append(outgoing, vertical, incoming);
              }
              lane.appendChild(connection);
            } else plane(x + 24, y + blockHeight - 2, 2, 26, border, 1);
          }
          plane(x + left, stepY, blockWidth, blockHeight, accent, node.state === "unknown" ? .05 : node.kind === "excluded" ? .04 : .12);
          plane(x + left, stepY, 3, blockHeight, accent, 1);
          const button = make("button", "flow-node " + node.state + " " + node.kind + (isPrompt ? " flow-prompt" : "") + (stepView ? " flow-step-node" : "") + ((view === "steps" || stepView) && node.kind === "tool" ? " flow-operation" : "") + ((view === "steps" || stepView) && node.kind === "tool" && (node.operationDiff || node.operationPreview) ? " flow-operation-preview" : "") + ((view === "steps" || stepView) && node.kind === "note" ? " flow-thinking-note" : "")); button.type = "button";
          button.style.height = blockHeight + "px";
          const target = node.prompt || prompt;
          button.classList.toggle("selected", selectedKey === String(target.key || target.time) + ":" + node.kind + ":" + node.title);
          button.style.top = (thinkingGroup && (node.kind === "tool" || node.kind === "note") ? y - Number.parseFloat(thinkingGroup.style.top) : stepView ? y : stepY) + "px"; if (stepView) button.style.left = left + "px"; button.style.setProperty("--flow-accent", accent);
          const editGroupHeader = roundRun?.editRounds && row === roundRun.rows[0];
          button.setAttribute("aria-label", (stepView ? "Prompt " + promptNumber + ", " : "Prompt " + promptNumber + ": ")
            + (editGroupHeader ? "Edit group, " + effectiveToolCount + " tool calls" : node.title + ", " + node.label));
          button.title = editGroupHeader ? node.inferredEdit ? "Edit group · inferred from tool calls" : "Edit group · visual grouping of recorded rounds" : node.title + ": " + node.label;
          if (isPrompt) {
            button.appendChild(make("span", "flow-model", modelName(prompt)));
            const promptText = make("span", "flow-prompt-text", node.label); button.appendChild(promptText);
            const info = usageLines(actualUsage);
            const footer = make("span", "flow-prompt-footer");
            footer.appendChild(make("strong", "", "Prompt " + promptNumber));
            if (topicNumber) { const badge = make("span", "flow-topic-badge", "T" + topicNumber); badge.style.color = topicAccent; footer.appendChild(badge); }
            footer.appendChild(make("small", "flow-usage", info.join(" · ")));
            footer.title=info.join(" · ");
            button.appendChild(footer);
          } else {
            const sharedCard = view === "steps" || stepView;
            let cardTitle = compactRound ? modelName(target) + " · processing"
              : stepView && preparationRows.has(row) && node.kind === "request" ? "VERTEX → " + modelName(target)
                : node.kind === "tool" ? node.title + (node.fileName ? " · " + node.fileName : "")
                  : node.kind === "note" ? "Thinking" : node.title;
            if (stepView && stepPosition && stepRuns[stepPosition.column]?.rows[0] === row && stepRuns[stepPosition.column]?.vertexRound !== 0) {
              const run = stepRuns[stepPosition.column];
              if (node.runCard) cardTitle = node.title;
              else if (run.editRounds) cardTitle = "Edit group · " + modelName(target);
              else if (node.inferredTools) cardTitle = "Tool group · " + modelName(target);
              else if (run.round != null) cardTitle = "Round " + run.round + ": " + modelName(target);
              else if (run.side === "VERTEX") cardTitle = "VERTEX: " + cardTitle;
              else if (run.side === "User") cardTitle = "User: " + cardTitle;
              else if (run.isModel) cardTitle = node.kind === "request"
                ? "VERTEX → " + modelName(target) : (node.kind === "answer" || node.title === "Response")
                  ? modelName(target) + " · Response" : modelName(target) + " · processing";
            }
            button.appendChild(make("strong", "", (sharedCard && node.kind === "tool" && node.toolNumber ? node.toolNumber + ". " : "") + cardTitle));
            if (stepView && preparationRows.has(row)) button.className += " flow-step-service";
            if (sharedCard && node.metrics) {
              button.appendChild(make("small", "flow-usage", node.metrics));
              button.title += "\n" + node.metrics + " · Local result before provider encoding; code counts are Unicode code points.";
            }
            if (sharedCard && node.usagePreview?.length) {
              button.appendChild(make("span", "flow-step-preview", node.usagePreview.join("\n")));
            }
            if (sharedCard && !compactRound && (node.kind === "model" || node.kind === "note") && node.preview) {
              const paragraphs = stepView && thinkingParagraphs.get(row);
              if (paragraphs) paragraphs.forEach(text => button.appendChild(make("span", "flow-step-preview", text)));
              else button.appendChild(make("span", "flow-step-preview", node.preview));
              button.title += "\n" + node.preview;
            }
            if ((stepView || view === "steps") && node.kind === "tool" && node.operationDiff) {
              const diff = make("span", "flow-step-preview flow-step-diff");
              node.operationDiff.changes.forEach(change => {
                const line = make("span", "flow-diff-change");
                if (change.prefix) line.appendChild(document.createTextNode(change.prefix));
                if (change.removed) line.appendChild(make("del", "flow-diff-removed", change.removed));
                if (change.added) line.appendChild(make("ins", "flow-diff-added", change.added));
                if (change.suffix) line.appendChild(document.createTextNode(change.suffix));
                diff.appendChild(line);
              });
              if (!node.operationDiff.removed.length && !node.operationDiff.added.length) diff.appendChild(make("span", "flow-diff-empty", "Edit applied"));
              button.appendChild(diff);
            } else if (sharedCard && node.kind === "tool") {
              if (node.toolCommand) button.appendChild(make("span", "flow-step-preview flow-step-command", node.toolCommand));
              if (node.operationPreview) button.appendChild(make("span", "flow-step-preview", node.operationPreview));
            }
            else if ((stepView || view === "steps") && node.preview && (node.kind === "request" || node.kind === "user" || node.kind === "user_interjection" || node.title === "Response"))
              button.appendChild(make("span", "flow-step-preview " + (node.title === "Response" ? "flow-step-answer" : "flow-step-user-prompt"), node.preview));
            if (sharedCard && node.kind === "screenshot") {
              const tiles = make("span", "flow-step-screenshot-tiles");
              const tile = make("span", "flow-step-screenshot-tile");
              tile.append(make("strong", "", node.screenshot?.title || node.title), make("small", "", node.screenshot?.preview || node.label));
              tiles.appendChild(tile);
              button.appendChild(tiles);
            }
            if ((!sharedCard || node.kind !== "tool" && node.kind !== "note")
              && !(sharedCard && node.preview && (node.kind === "request" || node.kind === "user" || node.kind === "user_interjection" || node.title === "Response"))
              && !(sharedCard && node.kind === "screenshot")) {
              if (node.label) button.appendChild(make("span", "", compactRound && !node.runCard
                  ? effectiveToolCount + (effectiveToolCount === 1 ? " tool call" : " tool calls") : node.label));
            } else if (node.kind === "tool" && node.explanation && !node.operationPreview && !node.operationDiff) button.appendChild(make("span", "", node.explanation));
            if (stepView && roundRun?.rows[0] === row && roundRun.summary) {
              button.appendChild(make("small", "flow-usage", roundRun.summary));
              button.title += "\n" + roundRun.summary + " · Read C is recorded local result bytes; code counts are measured Unicode code points, not the accepted diff.";
            }
            if (node.prompt && node.prompt !== prompt && node.prompt.usage) {
              const own = groupUsage({ prompt: node.prompt }, node.prompt.costKind === "jev" ? "jev" : "model");
              if (own.costReported || own.input || own.output || own.cacheRead || own.cacheWrite) {
                const [spentText, costText] = usageLines(own);
                button.appendChild(make("small", "flow-usage", costText));
                button.title += "\n" + spentText + " · " + costText;
              }
            }
          }
          const detailNode = roundRun?.editRounds && row === roundRun.rows[0]
            ? { ...node, title: "Edit group", detailIndices: roundRun.editDetailIndices, model: undefined, editRounds: roundRun.editRounds } : node;
          if (node.kind === "screenshot" && node.screenshot?.file && options.openScreenshot) {
            button.title = "Open screenshot · " + (node.screenshot.preview || node.title);
            button.onclick = () => options.openScreenshot(node.screenshot.file);
          } else if (node.runCard && options.openRecording) {
            button.title = node.title + " · " + node.label + "\nOpen the recording";
            button.onclick = () => options.openRecording(node.runCard.recording);
          } else button.onclick = () => choose(target, detailNode, button);
          (thinkingGroup && (node.kind === "tool" || node.kind === "note") ? thinkingGroup : lane).appendChild(button); nodes.push({ node, button });
        });
        world.appendChild(lane);
        if (index) plane(x - 20, 38, 20, 2, border, 1);
      });
      world.style.width = width + "px"; world.style.height = height + "px"; world.style.transform = "scale(" + zoom + ")";
      zoomLabel.textContent = Math.round(zoom * 100) + "%";
      space.style.width = width * zoom + "px"; space.style.height = height * zoom + "px";
      // A remounted viewport has no scroll range until its content is sized.
      // Rebuilding cards can also temporarily clamp an existing viewport to zero.
      // Assigning the same offset still cancels a running smooth scroll, so write only a real change.
      if (viewport.scrollLeft !== scrollLeft) viewport.scrollLeft = scrollLeft;
      if (viewport.scrollTop !== scrollTop) viewport.scrollTop = scrollTop;
      viewportRestored = true;
      lastScrollLeft = viewport.scrollLeft;
      if (followRight && view === "step") {
        const contentWidth = width * zoom, right = Math.max(0, contentWidth - viewport.clientWidth);
        const itemCount = blocks[0]?.length || 0;
        const previousWidth = followedWidth ?? state.followedWidth;
        const previousItemCount = followedItemCount ?? state.followedItemCount;
        if (previousWidth == null) {
          if (!followPaused && state.scrollLeft == null) viewport.scrollLeft = right;
        } else if (!followPaused && previousItemCount != null && itemCount > previousItemCount) {
          // A persisted scroll offset may no longer be at the end when a live Flow is reopened.
          // Explicit manual scrolling pauses follow; otherwise every newly recorded step follows right.
          viewport.scrollTo({ left: right, behavior: "smooth" });
        }
        followedWidth = contentWidth;
        followedItemCount = itemCount;
      }
      previous.hidden = next.hidden = view === "step" || view === "context" || visiblePrompts.length <= pageSize;
      previous.disabled = page === 0; next.disabled = (page + 1) * pageSize >= visiblePrompts.length;
      range.textContent = !visiblePrompts.length ? "No requests" : view === "step" ? "Prompt " + (selectedPrompt + 1) + " · " + visiblePrompts.length + " shown" : (page * pageSize + 1) + "–" + Math.min((page + 1) * pageSize, visiblePrompts.length) + " / " + visiblePrompts.length + (selectedTopic === "all" ? " requests · scroll horizontally" : " requests · filtered by topic · scroll horizontally");
      schedule();
    }
    try {
      if (!win.THREE) throw Error("Three.js is unavailable");
      scene = new win.THREE.Scene(); geometry = new win.THREE.PlaneGeometry(1, 1);
      camera = new win.THREE.OrthographicCamera(0, 1, 0, -1, .1, 10); camera.position.z = 5;
      renderer = new win.THREE.WebGLRenderer({ alpha: true, antialias: true }); renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, 2));
      renderer.domElement.className = "flow-canvas"; stage.prepend(renderer.domElement);
    } catch (error) {
      hint.textContent = "Three.js unavailable; showing accessible flow blocks. " + error.message;
      shell.classList.add("flow-fallback");
      if (renderer) renderer.dispose(); renderer = null;
    }
    function changeZoom(value, pointX = viewport.clientWidth / 2, pointY = viewport.clientHeight / 2) {
      const next = Math.max(.08, Math.min(3, value));
      if (Math.abs(next - zoom) < .001) return;
      const worldX = (viewport.scrollLeft + pointX) / zoom, worldY = (viewport.scrollTop + pointY) / zoom;
      zoom = next; layout();
      viewport.scrollLeft = worldX * zoom - pointX;
      viewport.scrollTop = worldY * zoom - pointY;
      schedule();
    }
    function setView(nextView) { view = nextView; stepButton.classList.toggle("active", view === "step"); stepsButton.classList.toggle("active", view === "steps"); contextButton.classList.toggle("active", view === "context"); stepButton.setAttribute("aria-pressed", String(view === "step")); stepsButton.setAttribute("aria-pressed", String(view === "steps")); contextButton.setAttribute("aria-pressed", String(view === "context"));
      stats.hidden = view !== "context";
      previous.hidden = next.hidden = view === "step" || visiblePrompts.length <= pageSize;
      stepSelect.hidden = view !== "step" || visiblePrompts.length < 2;
      hint.textContent = view === "context" ? "Each column uses the same KB scale and shows system context, questions and answers, then tool results. Sizes come from the saved request and can be smaller when source content was sanitized. Ctrl + wheel zooms at the pointer." : view === "step" ? "Choose a prompt, then follow its recorded user action, model steps, tool calls and response from left to right. Select a card to inspect its recorded details." : "Top → bottom: recorded stages. Left → right: prompts. Click a block to open its recorded details. Ctrl + wheel zooms at the pointer."; layout(); }
    stepButton.onclick = () => setView("step"); stepsButton.onclick = () => setView("steps"); contextButton.onclick = () => setView("context");
    topicFilter.onchange = () => { selectedTopic=topicFilter.value;visiblePrompts=fillFilters();page=0;if(dialog.open)dialog.close();inspector.replaceChildren();viewport.scrollLeft=0;stepSelect.hidden=view!=="step"||visiblePrompts.length<2;options?.onTopicChange?.(selectedTopic);layout(); };
    stepSelect.onchange = () => { selectedPrompt = Math.max(0, Math.min(prompts.length - 1, Number(stepSelect.value) || 0)); viewport.scrollLeft = 0; if(dialog.open)dialog.close(); inspector.replaceChildren(); layout(); };
    previous.onclick = () => { page--; viewport.scrollLeft = 0; if(dialog.open)dialog.close(); inspector.replaceChildren(); layout(); };
    next.onclick = () => { page++; viewport.scrollLeft = 0; if(dialog.open)dialog.close(); inspector.replaceChildren(); layout(); };
    zoomOut.onclick = () => changeZoom(zoom / 1.15); zoomIn.onclick = () => changeZoom(zoom * 1.15);
    fit.onclick = () => changeZoom(stage.clientWidth / (view === "step" ? (world.offsetWidth || 1236) : Math.min(pageSize, visiblePrompts.length) * 280 + 24));
    const wheelZoom = event => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const bounds = viewport.getBoundingClientRect();
      changeZoom(zoom * Math.exp(-event.deltaY / 320), event.clientX - bounds.left, event.clientY - bounds.top);
    };
    viewport.addEventListener("wheel", wheelZoom, { passive: false });
    const onScroll = () => {
      const current=viewport.scrollLeft;
      if(followRight&&current<lastScrollLeft)followPaused=true;
      else if(followRight&&followPaused&&current>=Math.max(0,world.offsetWidth*zoom-viewport.clientWidth)-32)followPaused=false;
      lastScrollLeft=current;schedule();
    };
    viewport.addEventListener("scroll", onScroll);
    // A panel that is still settling changes the viewport width after mount. Keep following,
    // but do not replace the round's smooth movement with an instantaneous assignment.
    const onResize = () => {
      if (followRight && view === "step" && !followPaused) {
        const right = Math.max(0, world.offsetWidth * zoom - viewport.clientWidth);
        if (viewport.scrollLeft !== right) viewport.scrollTo({ left: right, behavior: "smooth" });
        lastScrollLeft = viewport.scrollLeft;
      }
      schedule();
    };
    const resize = new win.ResizeObserver(onResize); resize.observe(stage);
    const theme = new win.MutationObserver(layout); theme.observe(doc.body, { attributes: true, attributeFilter: ["class", "style"] });
    const lost = event => { event.preventDefault(); shell.classList.add("flow-fallback"); hint.textContent = "Graphics context lost; flow blocks and details remain available."; };
    renderer?.domElement.addEventListener("webglcontextlost", lost);
    setView(["steps", "context"].includes(state.view) ? state.view : "step");
    return () => { Object.assign(state, { page, zoom, view, selectedPrompt, topicFilter: selectedTopic, scrollLeft: viewport.scrollLeft, scrollTop: viewport.scrollTop, followedWidth, followedItemCount, followPaused }); disposed = true; revealTimers.forEach(timer => win.clearTimeout(timer)); revealTimers.clear(); if(dialog.open)dialog.close(); if (frame) win.cancelAnimationFrame(frame); resize.disconnect(); theme.disconnect(); viewport.removeEventListener("scroll", onScroll); viewport.removeEventListener("wheel", wheelZoom); release(); geometry?.dispose(); renderer?.domElement.removeEventListener("webglcontextlost", lost); renderer?.dispose(); renderer?.forceContextLoss(); shell.remove(); };
  }
  const api = { summary, timeBreakdown, stages, contextStages, contextStats, chronologicalStages, groupPrompts, groupUsage, usageLines, providerUsage, mount };
  if (typeof module === "object" && module.exports) module.exports = api; else root.vertexLogFlow = api;
})(typeof window === "object" ? window : globalThis);
