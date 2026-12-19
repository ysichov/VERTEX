"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { startClient } = require("../../vscode/mcp-external");

async function main([mode, file, connection = "0", session = "0"]) {
  if (mode === "prepare") {
    if (![connection, session].every(n => /^\d+$/.test(n))) throw Error("Expected zero-based indexes");
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "vertex-java-"));
    const destination = path.join(dir, "screen.json");
    const source = fs.readFileSync(path.join(__dirname, "screen.js"), "utf8");
    fs.writeFileSync(file, 'var destination = ' + JSON.stringify(destination) +
      ', connectionIndex = ' + Number(connection) + ', sessionIndex = ' + Number(session) + ';\n' + source,
      { flag: "wx", mode: 0o600 });
    console.log(destination);
    return;
  }
  if (mode === "serve") {
    const screen = JSON.parse(fs.readFileSync(file, "utf8"));
    const tool = { name: "sap_screen", description: "Read one SAP GUI Java snapshot of control IDs and types.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false } };
    for await (const line of require("node:readline").createInterface({ input: process.stdin })) {
      const { id, method, params } = JSON.parse(line);
      if (id == null) continue;
      let result;
      if (method === "initialize") result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
        serverInfo: { name: "vertex-java-probe", version: "0.1" } };
      if (method === "tools/list") result = { tools: [tool] };
      if (method === "tools/call" && params.name === tool.name)
        result = { content: [{ type: "text", text: JSON.stringify(screen) }] };
      console.log(JSON.stringify({ jsonrpc: "2.0", id, ...(result ? { result } :
        { error: { code: -32601, message: "Unknown method or tool" } }) }));
    }
    return;
  }
  if (mode !== "verify" || !file) throw Error("Use prepare script.js [connection session] or verify screen.json");
  const client = startClient({ name: "Java probe", command: process.execPath, args: [__filename, "serve", file] }, process.env, 5000);
  try {
    const catalog = await client.open();
    if (!catalog.tools.some(t => t.name === "sap_screen")) throw Error("Missing sap_screen");
    const response = await client.call("sap_screen", {});
    const data = JSON.parse(response.content[0].text);
    require("node:assert/strict").deepEqual(data, JSON.parse(fs.readFileSync(file, "utf8")));
    if (data.error || data.controls.length < 2) throw Error(data.error || "Empty control tree");
    console.log(data.session, data.controls.length, "controls", data.skipped, "skipped", "truncated:", data.truncated);
    console.log([...new Set(data.controls.map(c => c.type))]);
  } finally { client.stop(); }
}
main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
