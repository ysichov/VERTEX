"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SERVER = `require("readline").createInterface({ input: process.stdin }).on("line", line => {
  const m = JSON.parse(line); if (m.id === undefined) return;
  const tool = name => ({ name, inputSchema: { type: "object", properties: {} } });
  const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {} }
    : m.method === "tools/list" ? { tools: [tool("read_it"), tool("delete_it")] }
    : { content: [{ type: "text", text: "ran " + m.params.name }] };
  console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
});`;

async function setup(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-switch-")), script = path.join(dir, "server.js");
  fs.writeFileSync(script, SERVER);
  const server = name => ({ name, command: process.execPath, args: [script], env: {} });
  const settings = { mcpServer: "ONE", mcpServers: [server("ONE"), server("TWO")],
    toolsets: [{ name: "Two's", server: "TWO", tools: ["*"], always: true }] };
  const vscode = { ConfigurationTarget: { Global: 1 }, workspace: { getConfiguration: () => ({
    get: (key, fallback) => settings[key] ?? fallback, update: async (key, value) => { settings[key] = value; } }) } };
  let catalog = {};
  const manager = require("../mcp-external").create({ vscode, password: async () => "pw", storage: null,
    active: () => ({ system: { name: "A4H", url: "https://a4h.example:44300", user: "DEV", client: "001", authType: "basic" } }),
    catalog: { get: () => catalog, update: async value => { catalog = value; } } });
  const tools = manager.wrap({ schemas: [], instructions: "", execute: async name => { throw new Error("Unknown tool " + name); } });
  try { await run({ manager, tools, settings, names: () => tools.schemas.map(t => t.name) }); }
  finally { manager.stop(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
}

test("a tool switched off is gone from a running server at once: not offered, not run, named to the model", () => setup(async ({ manager, tools, settings, names }) => {
  await manager.prepare();
  assert.deepEqual(names(), ["read_it", "delete_it", "enable_toolset"]);
  await manager.saveSwitches({ ONE: { off: false, hidden: ["delete_it"] } });
  assert.deepEqual(settings.mcpConfig, { ONE: { hidden: ["delete_it"] } });
  assert.deepEqual(names(), ["read_it", "enable_toolset"]);
  assert.equal(await tools.execute("read_it", {}), "ran read_it");
  await assert.rejects(tools.execute("delete_it", {}), /Unknown tool delete_it/);
  await assert.rejects(manager.runTool("ONE", "delete_it", {}), /no tool delete_it/);
  assert.match(tools.instructions, /switched off these tools of ONE.*delete_it/);
  // The window still lists it, unticked, so it can be switched on again.
  assert.deepEqual(manager.overview()[0].tools.map(t => [t.name, t.on]), [["read_it", true], ["delete_it", false]]);
  await manager.saveSwitches({ ONE: { off: false, hidden: [] } });
  assert.deepEqual(settings.mcpConfig, {});
  assert.equal(await tools.execute("delete_it", {}), "ran delete_it");
}));

test("a server switched off leaves the list, stops, and takes its toolset with it; the one in use cannot be switched off", () => setup(async ({ manager, tools, settings, names }) => {
  await manager.prepare();
  await tools.execute("enable_toolset", { toolset: "Two's" });
  assert.equal(manager.isRunning("TWO"), true);
  await manager.saveSwitches({ TWO: { off: true, hidden: null } });
  assert.equal(manager.isRunning("TWO"), false);
  assert.deepEqual(manager.choices(), ["VERTEX", "ONE", "VERTEX Orchestrator"]);
  assert.deepEqual(names(), ["read_it", "delete_it"]);
  await assert.rejects(manager.refresh("TWO"), /TWO is switched off/);
  await assert.rejects(manager.saveSwitches({ ONE: { off: true, hidden: [] } }), /ONE is in use/);
  assert.deepEqual(settings.mcpConfig, { TWO: { off: true } });
}));

test("tools of a toolset follow their server's ticks", () => setup(async ({ manager, tools, settings, names }) => {
  settings.mcpServer = "VERTEX";
  await manager.saveSwitches({ TWO: { off: false, hidden: ["delete_it"] } });
  await tools.execute("enable_toolset", { toolset: "Two's" });
  assert.deepEqual(names(), ["enable_toolset", "read_it"]);
  await manager.saveSwitches({ TWO: { off: false, hidden: ["read_it"] } });
  assert.deepEqual(names(), ["enable_toolset", "delete_it"]);
}));
