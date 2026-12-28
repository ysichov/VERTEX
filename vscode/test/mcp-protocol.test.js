"use strict";
/* The client of external MCP servers with servers of both protocol eras. */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startClient, startHttpClient } = require("../mcp-external");

const META = "io.modelcontextprotocol/";
const DISCOVER = { resultType: "complete", supportedVersions: ["2026-07-28"], capabilities: { tools: {} }, instructions: "new",
  _meta: { [META + "serverInfo"]: { name: "fake", version: "9.1" } } };
const tool = (name, properties = {}) => ({ name, inputSchema: { type: "object", properties } });
const text = value => ({ resultType: "complete", content: [{ type: "text", text: value }] });

/* A stdio server whose ANSWER(message, count) gives { result } or { error }, or nothing to stay silent. */
async function stdio(answer, run) {
  const script = `const answer = ${answer}; const seen = [];
    require("readline").createInterface({ input: process.stdin }).on("line", line => {
      const m = JSON.parse(line); seen.push(m.method); if (m.id === undefined) return;
      const reply = answer(m, seen); if (reply) console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...reply }));
    });`;
  const file = require("node:path").join(require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "vertex-mcp-")), "server.js");
  require("node:fs").writeFileSync(file, script);
  const client = startClient({ name: "FAKE", command: process.execPath, args: [file] }, process.env, 20000);
  try { await run(client); } finally { client.stop(); }
}

/* An HTTP server whose ANSWER(message, headers) gives { status, headers, result | error | body }. */
async function web(answer, run) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      const message = JSON.parse(body);
      seen.push({ message, headers: req.headers });
      const { status = 200, headers = {}, body: raw, ...reply } = answer(message, req.headers) || { status: 202, body: "" };
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(raw !== undefined ? raw : JSON.stringify({ jsonrpc: "2.0", id: message.id, ...reply }));
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try { await run(startHttpClient({ name: "FAKE", url: "http://127.0.0.1:" + server.address().port + "/mcp" }, 10000), seen); }
  finally { server.closeAllConnections(); server.close(); }
}

test("stdio: a server of the new era is used without initialize, with _meta on every request", () => stdio(`(m, seen) => {
    if (m.params?._meta?.["${META}protocolVersion"] !== "2026-07-28" || !m.params._meta["${META}clientCapabilities"]) return { error: { code: -32602, message: "no _meta" } };
    if (m.method === "server/discover") return { result: ${JSON.stringify(DISCOVER)} };
    if (m.method === "tools/list") return { result: { resultType: "complete", tools: [${JSON.stringify(tool("a"))}] } };
    return { result: { content: [{ type: "text", text: seen.join() }] } };
  }`, async client => {
  const opened = await client.open();
  assert.deepEqual([opened.version, opened.instructions, opened.tools.map(t => t.name)], ["9.1", "new", ["a"]]);
  assert.equal((await client.call("a", {})).content[0].text, "server/discover,tools/list,tools/call");
}));

for (const [name, reply] of [["an unknown method", `{ error: { code: -32601, message: "no" } }`],
  ["its own error code", `{ error: { code: -32000, message: "not initialized" } }`],
  ["a result that is no discovery", `{ result: { content: [] } }`],
  ["the old versions it supports", `{ error: { code: -32022, message: "no", data: { supported: ["2025-11-25"] } } }`]]) {
  test("stdio: an old server that answers server/discover with " + name + " gets the handshake", () => stdio(`(m, seen) => {
      if (m.method === "server/discover") return ${reply};
      if (m.method === "initialize") return { result: { protocolVersion: m.params.protocolVersion, serverInfo: { version: "1.2" }, instructions: "old" } };
      if (m.method === "tools/list") return { result: { tools: [${JSON.stringify(tool("a"))}] } };
      return { result: { content: [{ type: "text", text: seen.join() + " " + ("_meta" in m.params) }] } };
    }`, async client => {
    const opened = await client.open();
    assert.deepEqual([opened.version, opened.instructions], ["1.2", "old"]);
    assert.equal((await client.call("a", {})).content[0].text,
      "server/discover,initialize,notifications/initialized,tools/list,tools/call false");
  }));
}

test("stdio: an old server that ignores server/discover gets the handshake after the wait", () => stdio(`m =>
    m.method === "server/discover" ? null
      : m.method === "initialize" ? { result: { protocolVersion: "2025-06-18", serverInfo: { version: "1" } } } : { result: { tools: [] } }`,
async client => { assert.equal((await client.open()).version, "1"); }));

test("a server of versions VERTEX does not speak is an error naming both sides", () => stdio(`m =>
    ({ error: { code: -32022, message: "no", data: { supported: ["2030-01-01"] } } })`,
async client => { await assert.rejects(client.open(), /FAKE speaks MCP 2030-01-01; VERTEX speaks 2026-07-28/); }));

test("a result that asks for input is an error; one that only returns a state is asked again with it", () => stdio(`m => {
    if (m.method === "server/discover") return { result: ${JSON.stringify(DISCOVER)} };
    if (m.method === "tools/list") return { result: { tools: [] } };
    if (m.params.name === "ask") return { result: { resultType: "input_required", inputRequests: { q: { method: "elicitation/create" } } } };
    return { result: m.params.requestState === "s7" ? { resultType: "complete", content: "done" } : { resultType: "input_required", requestState: "s7" } };
  }`, async client => {
  await client.open();
  await assert.rejects(client.call("ask", {}), /asks for input VERTEX cannot give.*elicitation\/create/);
  assert.equal((await client.call("again", {})).content, "done");
}));

test("HTTP: the new era sends its headers, repeats marked arguments and leaves out an invalid tool", async t => {
  const warned = t.mock.method(console, "warn", () => {});
  const tools = [tool("Zeige_ü", { where: { type: "object", properties: { region: { type: "string", "x-mcp-header": "Region" } } },
    deep: { type: "boolean", "x-mcp-header": "Deep" }, none: { type: "string", "x-mcp-header": "None" }, "x-mcp-header": { type: "string" } }),
  tool("bad", { list: { type: "array", items: { type: "string", "x-mcp-header": "Item" } } })];
  await web(message => message.method === "server/discover" ? { result: DISCOVER, headers: { "Mcp-Session-Id": "s1" } }
    : message.method === "tools/list" ? { result: { resultType: "complete", tools } } : { result: text("ran") }, async (client, seen) => {
    assert.deepEqual((await client.open()).tools.map(t => t.name), ["Zeige_ü"]);
    assert.match(warned.mock.calls[0].arguments[0], /tool bad of MCP server FAKE is left out/);
    await client.call("Zeige_ü", { where: { region: " Köln" }, deep: true });
    assert.deepEqual(seen.map(s => s.message.method), ["server/discover", "tools/list", "tools/call"]);
    for (const { message, headers } of seen) {
      assert.equal(headers["mcp-protocol-version"], message.params._meta[META + "protocolVersion"]);
      assert.equal(headers["mcp-method"], message.method);
      assert.equal(headers["mcp-session-id"], undefined);
    }
    const base64 = value => "=?base64?" + Buffer.from(value).toString("base64") + "?=";
    const { headers } = seen[2];
    assert.deepEqual([headers["mcp-name"], headers["mcp-param-region"], headers["mcp-param-deep"], headers["mcp-param-none"]],
      [base64("Zeige_ü"), base64(" Köln"), "true", undefined]);
  });
});

test("HTTP: a header mismatch reads the tools again and repeats the call once", async () => {
  let listed = 0;
  await web((message, headers) => message.method === "server/discover" ? { result: DISCOVER }
    : message.method === "tools/list" ? { result: { tools: [tool("a", { x: { type: "integer", ...(listed++ ? { "x-mcp-header": "X" } : {}) } })] } }
    : headers["mcp-param-x"] === "4" ? { result: text("ran") } : { status: 400, error: { code: -32020, message: "Header mismatch" } }, async client => {
    await client.open();
    assert.equal((await client.call("a", { x: 4 })).content[0].text, "ran");
    assert.equal(listed, 2);
  });
});

for (const [name, refusal] of [["400 with its own error", { status: 400, error: { code: -32600, message: "Protocol version is not supported." } }],
  ["400 with plain text", { status: 400, body: "No valid session" }], ["404 without a body", { status: 404, body: "" }],
  ["200 with an unknown method", { error: { code: -32601, message: "no" } }]]) {
  test("HTTP: an old server that answers " + name + " gets the handshake and its session", () => web((message, headers) => {
    if (message.method === "server/discover") return { ...refusal, headers: { "Mcp-Session-Id": "probe" } };
    if (message.method === "initialize") return { result: { protocolVersion: "2025-06-18", serverInfo: { version: "1" } }, headers: { "Mcp-Session-Id": "s1" } };
    if (message.id === undefined) return null;
    return { result: message.method === "tools/list" ? { tools: [tool("a")] } : text(headers["mcp-session-id"] + " " + headers["mcp-method"]) };
  }, async (client, seen) => {
    await client.open();
    assert.equal(seen[1].headers["mcp-session-id"], undefined);
    assert.equal((await client.call("a", {})).content[0].text, "s1 undefined");
  }));
}

test("HTTP: a refused token is reported and no handshake is tried", () => web(() => ({ status: 401, body: "" }), async (client, seen) => {
  await assert.rejects(client.open(), /refused the token \(HTTP 401\)/);
  assert.equal(seen.length, 1);
}));

test("the VERTEX MCP server opens with this client", async () => {
  const server = require("../mcp").create({ fetch: async () => { throw new Error("no SAP"); }, version: "7",
    context: { secrets: { get: async () => "t", store: async () => {} } }, port: 0 });
  const running = await server.start();
  try {
    const opened = await startHttpClient({ name: "VERTEX", url: running.url, headers: { Authorization: "Bearer t" } }, 10000).open();
    assert.equal(opened.version, "7");
    assert.ok(opened.tools.length > 0);
  } finally { await server.stop(); }
});
