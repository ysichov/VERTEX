"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { EventEmitter } = require("node:events");
const { createInterface } = require("node:readline");
const assistant = require("../assistant");
const { PROVIDERS } = require("../model-config");

test("Antigravity follows ChatGPT and uses the request's VERTEX MCP tools", async () => {
  const codex = PROVIDERS.findIndex(provider => provider.id === "codex");
  assert.equal(PROVIDERS[codex + 1].id, "antigravity");
  const authorization = new Map();
  const spawn = (_command, args) => {
    assert.equal(args[0], "acp");
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      exitCode: null, signalCode: null, kill() { child.stdin.end(); child.stdout.end(); }
    });
    const send = message => child.stdout.write(JSON.stringify(message) + "\n");
    createInterface({ input: child.stdin }).on("line", line => {
      const message = JSON.parse(line);
      const reply = result => send({ id: message.id, result });
      if (message.method === "initialize") {
        reply({ protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true } } });
      } else if (message.method === "session/new") {
        assert.deepEqual(message.params.mcpServers, [{
          type: "http", name: "vertex", url: "http://127.0.0.1:43210/chat/test",
          headers: [{ name: "Authorization", value: "Bearer ephemeral" }]
        }]);
        reply({ sessionId: "test", models: { currentModelId: "gemini-test" } });
      } else if (message.method === "session/prompt") {
        assert.match(message.params.prompt[0].text, /Return one JSON object/);
        for (const [id, serverName, toolName] of [[10, "vertex", "read_demo"], [11, "other", "read_demo"], [12, "vertex", "unknown"]]) {
          send({ id, method: "session/request_permission", params: { sessionId: "test",
            toolCall: { name: "call_mcp_tool", rawInput: { ServerName: serverName, ToolName: toolName } },
            options: [{ kind: "allow_once", optionId: "once" }] } });
        }
        send({ method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { text: '{"answer":"43"}' } } } });
        reply({ stopReason: "end_turn" });
      } else if (message.result) {
        authorization.set(message.id, message.result.outcome.outcome);
      }
    });
    return child;
  };
  const result = await assistant.ask({
    assistant: "antigravity", executable: "fake-agy", spawn, tools: ["read_demo"],
    url: "http://127.0.0.1:43210/chat/test", token: "ephemeral", prompt: "Read the report.",
    schema: { type: "object" }, structuredResult: true, timeout: 5000
  });
  assert.deepEqual(result, { plan: { answer: "43" }, model: "gemini-test" });
  assert.deepEqual([...authorization.values()], ["selected", "cancelled", "cancelled"]);
});

test("Antigravity is told of its own web search only for a Web request", async () => {
  const prompts = [];
  const spawn = () => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      exitCode: null, signalCode: null, kill() { child.stdin.end(); child.stdout.end(); }
    });
    const send = message => child.stdout.write(JSON.stringify(message) + "\n");
    createInterface({ input: child.stdin }).on("line", line => {
      const message = JSON.parse(line);
      const reply = result => send({ id: message.id, result });
      if (message.method === "initialize") reply({ protocolVersion: 1, agentCapabilities: {} });
      else if (message.method === "session/new") reply({ sessionId: "s3", models: { currentModelId: "gemini-test" } });
      else if (message.method === "session/prompt") {
        prompts.push(message.params.prompt[0].text);
        send({ method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { text: "Done." } } } });
        reply({ stopReason: "end_turn" });
      }
    });
    return child;
  };
  const request = { assistant: "antigravity", executable: "fake-agy", spawn, prompt: "News?", timeout: 5000 };
  await assistant.ask({ ...request, nativeWebSearch: true });
  await assistant.ask(request);
  assert.match(prompts[0], /built-in search_web tool/);
  assert.doesNotMatch(prompts[1], /search_web/);
});

test("Antigravity thought blocks reach the log as thinking notes, split where the agent acts", async () => {
  const spawn = () => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      exitCode: null, signalCode: null, kill() { child.stdin.end(); child.stdout.end(); }
    });
    const send = message => child.stdout.write(JSON.stringify(message) + "\n");
    const update = (sessionUpdate, text) => send({ method: "session/update", params: { update: { sessionUpdate, content: { text } } } });
    createInterface({ input: child.stdin }).on("line", line => {
      const message = JSON.parse(line);
      const reply = result => send({ id: message.id, result });
      if (message.method === "initialize") reply({ protocolVersion: 1, agentCapabilities: {} });
      else if (message.method === "session/new") reply({ sessionId: "s1", models: { currentModelId: "gemini-test" } });
      else if (message.method === "session/prompt") {
        update("agent_thought_chunk", "Logs are missing; ");
        update("agent_thought_chunk", "reading the extension.");
        send({ method: "session/update", params: { update: { sessionUpdate: "tool_call", toolCallId: "t1", title: "Read" } } });
        update("agent_thought_chunk", "Found completeReplay.");
        update("agent_message_chunk", "Done.");
        update("agent_thought_chunk", "Nothing else to check.");
        reply({ stopReason: "end_turn" });
      }
    });
    return child;
  };
  const steps = [], progress = [];
  const result = await assistant.ask({
    assistant: "antigravity", executable: "fake-agy", spawn, prompt: "Why are the logs missing?", timeout: 5000,
    onStep: step => steps.push(step), onProgress: update => progress.push(update)
  });
  assert.deepEqual(result, { plan: { answer: "Done.", navigation: null }, model: "gemini-test" });
  assert.deepEqual(steps, [
    { kind: "note", id: "s1:thought:1", note: "thinking", text: "Logs are missing; reading the extension." },
    { kind: "note", id: "s1:thought:2", note: "thinking", text: "Found completeReplay." },
    { kind: "note", id: "s1:thought:3", note: "thinking", text: "Nothing else to check." }
  ]);
  assert.equal(progress.filter(update => update.thinking).at(-1).thinking,
    "Logs are missing; reading the extension.Found completeReplay.Nothing else to check.");
});

test("A stopped Antigravity request still logs the thought block it was in", async () => {
  const controller = new AbortController();
  const spawn = () => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      exitCode: null, signalCode: null, kill() { child.stdin.end(); child.stdout.end(); }
    });
    const send = message => child.stdout.write(JSON.stringify(message) + "\n");
    const thought = text => send({ method: "session/update", params: { update: { sessionUpdate: "agent_thought_chunk", content: { text } } } });
    createInterface({ input: child.stdin }).on("line", line => {
      const message = JSON.parse(line);
      const reply = result => send({ id: message.id, result });
      if (message.method === "initialize") reply({ protocolVersion: 1, agentCapabilities: {} });
      else if (message.method === "session/new") reply({ sessionId: "s2", models: { currentModelId: "gemini-test" } });
      else if (message.method === "session/prompt") { thought("Reading the "); thought("extension."); }
    });
    return child;
  };
  const steps = [];
  await assert.rejects(assistant.ask({
    assistant: "antigravity", executable: "fake-agy", spawn, prompt: "Why?", timeout: 5000, signal: controller.signal,
    onStep: step => steps.push(step),
    onProgress: update => { if (update.thinking === "Reading the extension.") controller.abort(); }
  }), /stopped/);
  assert.deepEqual(steps, [{ kind: "note", id: "s2:thought:1", note: "thinking", text: "Reading the extension." }]);
});
