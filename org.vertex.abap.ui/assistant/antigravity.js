"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

function locate(configured) {
  const windows = process.platform === "win32";
  const name = windows ? "agy.exe" : "agy";
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean)
    .concat(path.join(os.homedir(), ".local", "bin"));
  if (windows && process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, "agy", "bin"));
  const candidates = configured ? [configured] : dirs.map(dir => path.join(dir.replace(/^"|"$/g, ""), name));
  const executable = candidates.find(file => {
    if (!path.isAbsolute(file)) return false;
    try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile(); }
    catch { return false; }
  });
  if (!executable) throw new Error("Install Antigravity CLI or set vertex.ai.antigravityPath to the full path of agy.");
  return executable;
}

// The temporary directory keeps the agent separate from the editor workspace.
// Project files and SAP operations go through the tools scoped by the host.
async function withSession(options, use) {
  const executable = options.executable || locate();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-antigravity-"));
  let child, lines, timer, sessionId, failed, nextId = 0;
  const pending = new Map();
  const confidential = text => {
    const message = String(text || "");
    return options.token ? message.replaceAll(options.token, "[redacted]") : message;
  };
  const fail = error => {
    if (failed) return;
    failed = error;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };
  const abort = () => {
    if (sessionId && child?.stdin.writable) send({ method: "session/cancel", params: { sessionId } });
    fail(new Error("Antigravity request stopped."));
    child?.kill();
  };
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const call = (method, params) => {
    if (failed) return Promise.reject(failed);
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });
  };
  const tools = new Set(options.tools || []);
  try {
    if (options.signal?.aborted) throw new Error("Antigravity request stopped.");
    child = (options.spawn || spawn)(executable, ["acp", "--include-default-customizations=false", "--disable-telemetry"],
      { cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    child.stderr.resume();
    child.on("error", error => fail(new Error("Antigravity could not start: " + confidential(error.message))));
    child.stdin.on("error", error => fail(new Error("Antigravity input closed: " + confidential(error.message))));
    child.on("close", code => fail(new Error("Antigravity closed before answering (exit " + code + ").")));
    lines = createInterface({ input: child.stdout });
    lines.on("line", line => {
      let message;
      try { message = JSON.parse(line); } catch { return; }
      if (message.method === "session/update") {
        options.update?.(message.params?.update);
      } else if (message.method === "session/request_permission" && message.id != null) {
        const tool = message.params?.toolCall;
        const input = tool?.rawInput;
        // VERTEX's own tool handler still applies its normal access and approval rules.
        const option = message.params?.sessionId === sessionId && tool?.name === "call_mcp_tool"
          && input?.ServerName === "vertex" && tools.has(input.ToolName)
          ? message.params?.options?.find(item => item.kind === "allow_once") : undefined;
        send({ id: message.id, result: { outcome: option
          ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" } } });
      } else if (message.method && message.id != null) {
        send({ id: message.id, error: { code: -32601, message: "The VERTEX host does not provide this operation." } });
      } else if (!message.method && pending.has(message.id)) {
        const request = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) {
          const detail = confidential(message.error.message);
          request.reject(new Error(/authentication required/i.test(detail)
            ? "Sign in to Antigravity in a terminal with agy acp --login, then try again."
            : "Antigravity: " + detail));
        } else request.resolve(message.result);
      }
    });
    options.signal?.addEventListener("abort", abort, { once: true });
    timer = setTimeout(() => {
      fail(new Error("Antigravity did not respond before the request deadline."));
      child.kill();
    }, options.timeout || 180000);
    const initialized = await call("initialize", { protocolVersion: 1, clientCapabilities: {},
      clientInfo: { name: "VERTEX", version: "1" } });
    if (initialized?.protocolVersion !== 1) throw new Error("This Antigravity CLI does not support ACP version 1.");
    const mcpServers = [];
    if (tools.size) {
      if (!initialized.agentCapabilities?.mcpCapabilities?.http) throw new Error("Update Antigravity CLI for ACP HTTP MCP support.");
      const url = new URL(options.url);
      if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.protocol !== "http:" || !options.token) {
        throw new Error("Antigravity requires the local VERTEX MCP endpoint.");
      }
      mcpServers.push({ type: "http", name: "vertex", url: url.href,
        headers: [{ name: "Authorization", value: "Bearer " + options.token }] });
    }
    const session = await call("session/new", { cwd, mcpServers });
    sessionId = session?.sessionId;
    if (!sessionId) throw new Error("Antigravity did not create an ACP session.");
    return await use(call, session, initialized.agentCapabilities || {});
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
    lines?.close();
    if (child && child.exitCode === null && child.signalCode === null) child.kill();
    await fs.promises.rm(cwd, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
}

function models(options) {
  return withSession({ ...options, timeout: options.timeout || 30000 }, async (_call, session, capabilities) =>
    (session.models?.availableModels || []).map(model => ({
      id: model.modelId, label: model.name || model.modelId,
      capabilities: { vision: capabilities.promptCapabilities?.image === true, web: false }
    })));
}

async function ask(options) {
  let answer = "", thought = "", note = "", notes = 0, sessionId = "";
  // A thought block ends where the agent does anything else; it goes to the log as one
  // thinking note, the way Codex's reasoning items do.
  const flushNote = () => {
    if (note && typeof options.onStep === "function") {
      options.onStep({ kind: "note", id: sessionId + ":thought:" + (++notes), note: "thinking", text: note });
    }
    note = "";
  };
  const update = message => {
    const text = message?.content?.text || "";
    if (message?.sessionUpdate === "agent_thought_chunk") {
      thought += text;
      note += text;
      options.onProgress?.({ thinking: thought });
      return;
    }
    flushNote();
    if (message?.sessionUpdate === "agent_message_chunk") {
      answer += text;
      if (options.proseAnswer || !options.schema) options.onProgress?.({ streaming: true, answer });
    }
  };
  return withSession({ ...options, update }, async (call, session, capabilities) => {
    ({ sessionId } = session);
    if (options.model && options.model !== session.models?.currentModelId) {
      await call("session/set_model", { sessionId, modelId: options.model });
    }
    const images = options.images || [];
    if (images.length && !capabilities.promptCapabilities?.image) throw new Error("This Antigravity CLI cannot receive screenshots.");
    const schema = options.proseAnswer ? null : options.schema;
    const prompt = [
      "Use only the VERTEX tools supplied for this request for external operations"
        + (options.nativeWebSearch ? ", and your built-in search_web tool for the web" : "") + ". Do not use built-in shell or filesystem tools.",
      options.instructions, options.prompt,
      schema && ("Return one JSON object, with no code fences or extra text, matching this schema:\n" + JSON.stringify(schema))
    ].filter(Boolean).join("\n\n");
    let result;
    try {
      result = await call("session/prompt", { sessionId, prompt: [
        { type: "text", text: prompt },
        ...images.map(image => ({ type: "image", mimeType: image.media_type, data: image.data }))
      ] });
    } finally {
      // Also when the request is stopped or fails mid-thought: the panel showed that thinking.
      flushNote();
    }
    if (!answer.trim()) throw new Error("Antigravity ended without an answer" + (result?.stopReason ? " (" + result.stopReason + ")" : "") + ".");
    const model = options.model || session.models?.currentModelId || "Antigravity";
    const text = answer.trim();
    if (/^⚠.*(?:valid license|eligibility|verify your account)/is.test(text)) throw new Error(text);
    if (!schema) return { plan: { answer: text, navigation: null }, model };
    try {
      const plan = JSON.parse(text.replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i, "$1"));
      if (plan && typeof plan === "object" && !Array.isArray(plan)) return { plan, model };
    } catch { /* Preserve a normal prose answer when no strict result was requested. */ }
    if (options.structuredResult) throw Object.assign(new Error("Antigravity did not return the requested JSON object."), { code: "STRUCTURED_FORMAT", model });
    return { plan: { answer: text, navigation: null }, model, unstructured: true };
  });
}

module.exports = { ask, locate, models };
