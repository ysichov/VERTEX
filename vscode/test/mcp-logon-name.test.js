"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// An MCP server whose only tool answers with the SAP Logon entry and the user it was started with.
const SERVER = `require("readline").createInterface({ input: process.stdin }).on("line", line => {
  const m = JSON.parse(line); if (m.id === undefined) return;
  const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {} }
    : m.method === "tools/list" ? { tools: [{ name: "started_with", inputSchema: { type: "object", properties: {} } }] }
    : { content: [{ type: "text", text: process.env.LOGON + "|" + process.env.SAP_USER } ] };
  console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
});`;

test("a SAP GUI server gets the SAP Logon entry of the active system, and does not start without one", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-logon-"));
  const script = path.join(dir, "server.js"), file = path.join(dir, "SAPUILandscape.xml");
  fs.writeFileSync(script, SERVER);
  fs.writeFileSync(file, `<Landscape><Services>
    <Service type="SAPGUI" name="Test &amp; Training" systemid="A4H" server="a4h.example:3200"/>
    <Service type="SAPGUI" name="Other" systemid="B4H" server="shared.example:3200"/>
    <Service type="SAPGUI" name="Third" systemid="C4H" server="shared.example:3201"/>
  </Services></Landscape>`);
  const settings = { mcpServers: [{ name: "GUI", command: process.execPath, args: [script], env: { LOGON: "${sapLogonName}", SAP_USER: "${sapUser}" } }] };
  const vscode = { workspace: { getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) } };
  let system;
  const manager = require("../mcp-external").create({ vscode, active: () => ({ system }), password: async () => "pw", storage: null, logonFiles: () => [file] });
  const started = async () => (await manager.runTool("GUI", "started_with", {})).content[0].text;
  const basic = { client: "100", authType: "basic" };
  try {
    system = { ...basic, name: "A4H", url: "https://A4H.example:44300", user: "ONE" };
    assert.equal(await started(), "Test & Training|ONE");
    system = { ...basic, name: "C4H", url: "https://shared.example:44301", user: "TWO", rfc: { ashost: "shared.example", sysnr: "01" } };
    assert.equal(await started(), "Third|TWO");
    system = { ...basic, name: "C4H", url: "https://shared.example:44302", user: "TWO" };
    await assert.rejects(started(), /several entries for C4H .*Other, Third/);
    system = { ...basic, name: "X4H", url: "https://x4h.example:44300", user: "THREE" };
    await assert.rejects(started(), /no entry for X4H/);
  } finally { manager.stop(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
