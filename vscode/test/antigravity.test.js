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
