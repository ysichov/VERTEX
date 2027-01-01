"use strict";
/* Chat MCP servers: the SAP tools of the VERTEX chat come from VERTEX itself or
   from an MCP server listed in vertex.chat.mcpServers (ARC-1, mcp-abap-adt, ...).
   The chosen server is started here over stdio with the active SAP system's
   url, user, client and password put into its environment. Nothing falls back:
   a server that does not start, or a system without a password, is an error
   the chat reports. */
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { landscape, landscapeFiles } = require("./system-setup");

const VERTEX = "VERTEX";
/* The SAP GUI server: screens, transactions, recorded report runs and the ABAP debugger. On Windows it is
   sap-gui-mcp.exe for SAP GUI for Windows; on macOS VERTEX's own sap-gui-java/server.js for SAP GUI for Java. */
const SAP_GUI = "GUI<->ABAP Script";
const JAVA_SERVER = path.join(__dirname, "sap-gui-java", "server.js");
/* Smart Debugger over DIAG: SAP GUI for Windows without GUI scripting, through VERTEX's own DIAG router
   (sap-gui-diag/router-host.mjs). Its server is VERTEX's sap-gui-diag/server.mjs; it works in SAP GUI windows (sapGui). */
const SAP_GUI_DIAG = "SAP GUI DIAG";
const DIAG_SERVER = path.join(__dirname, "sap-gui-diag", "server.mjs");
/* Jev selects a task-specific subset of VERTEX and ARC-1 tools before execution. */
const ORCHESTRATOR = "VERTEX Orchestrator";

// A query can fetch more evidence than the model needs. Keep provider totals
// intact and report the actual fetch separately from the rows sent to the LLM.
function llmQueryResult(value, limit) {
  let data = value;
  for (let layer = 0; layer < 4 && typeof data === "string"; layer++) {
    try { data = JSON.parse(data); } catch (_) { break; }
  }
  if (!data || typeof data !== "object" || !Array.isArray(data.rows) || !Array.isArray(data.columns) && typeof data.columns !== "string") return value;
  const fetched = data.rows.length, sent = Math.min(fetched, limit);
  const result = { ...data, rows: data.rows.slice(0, sent), rowsFetched: fetched, rowsSentToLlm: sent, llmRowLimit: limit,
    ...(sent < fetched ? { rowsOmittedForLlm: fetched - sent, llmNote: "Only the first " + sent + " fetched rows were sent to the model. Report found/fetched/sent counts separately. Narrow WHERE and select only needed columns, or use COUNT/GROUP BY for complete statistics; do not infer totals from this sample." } : {}) };
  return typeof value === "string" ? JSON.stringify(result) : result;
}
const ACCESS = {
  "read-only": { allowWrites: "false", allowTransportWrites: "false", allowedPackages: "$TMP", allowDataPreview: "false", allowFreeSql: "false", allowGitWrites: "false" },
  "write-tmp": { allowWrites: "true", allowTransportWrites: "false", allowedPackages: "$TMP", allowDataPreview: "false", allowFreeSql: "false", allowGitWrites: "false" },
  // Full access is everything ARC-1 offers on SAP: table preview, free SQL and Git writes included.
  "write": { allowWrites: "true", allowTransportWrites: "true", allowedPackages: "*", allowDataPreview: "true", allowFreeSql: "true", allowGitWrites: "true" }
};
/* mcp-abap-adt fixes its tool set per package since 19.0: core-ro serves the read-only tools, core adds the write ones. */
const ABAP_ADT_ACCESS = { "read-only": "@mcp-abap-adt/core-ro@23.1.0", "write": "@mcp-abap-adt/core@23.1.0" };

/* The write settings a server entry depends on, found by the placeholders it uses; shown when the server is first chosen. */
const WRITE_OPTIONS = [
  { setting: "arc1Access", uses: /\$\{arc1/, label: "What ARC-1 may change in SAP", choices: [
    { value: "read-only", label: "Read only: no writes, no transports" },
    { value: "write-tmp", label: "Write and activate in $TMP only" },
    { value: "write", label: "Full: write in any package, transports, table preview, free SQL, Git writes" }] },
  { setting: "abapAdtAccess", uses: /\$\{abapAdtPackage\}/, label: "What mcp-abap-adt may change in SAP", choices: [
    { value: "read-only", label: "Read only: its write tools are not offered" },
    { value: "write", label: "Write: create, change and activate objects" }] },
  { setting: "vspAccess", uses: /\$\{vsp/, label: "What vibing-steampunk may change in SAP", choices: [
    { value: "read-only", label: "Read only: every write is refused (--read-only)" },
    { value: "write", label: "Full: create, change, delete, activate, transports" }] }
];
/* vibing-steampunk takes its safety switches from the environment as well as from flags. */
const VSP_ACCESS = { "read-only": { readOnly: "true", transports: "false" }, "write": { readOnly: "false", transports: "true" } };

/* Whether COMMAND is on the PATH, asked before it is started: a shell's "not found" comes in the system's language. */
function commandExists(command, env) {
  if (/[\\/]/.test(command)) return require("fs").existsSync(command);
  const found = spawnSync(process.platform === "win32" ? "where" : "which", [command], { env, windowsHide: true });
  return found.status === 0;
}
function missingCommand(entry) {
  const error = new Error("MCP server " + entry.name + " could not be started: " + entry.command + " was not found in the executable search path."
    + (entry.command === "npx" ? " VERTEX also checks NVM and Homebrew installations on macOS. If Node.js is installed, check that its bin folder contains node and npx and is on PATH. Otherwise install Node.js (https://nodejs.org), which brings npm and npx, and restart VS Code."
      : entry.download ? " Download it from " + entry.download + ", then put its folder on PATH or set " + (entry.pathSetting || "this entry's command in vertex.chat.mcpServers") + " to the file's full path." : ""));
  error.nodeMissing = entry.command === "npx";
  return error;
}

/* Two eras of the protocol. From 2026-07-28 on there is no handshake and no session: every request names its version
   and client in _meta. Earlier versions open with initialize. A server is asked server/discover first, and its answer
   says which of the two it speaks (the specification's rules for a client that knows both). */
const MODERN = "2026-07-28";
const LEGACY = "2025-06-18";
const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const META = "io.modelcontextprotocol/";
const CLIENT = { name: "vertex", version: "1" };
const modernParams = params => ({ ...params, _meta: { [META + "protocolVersion"]: MODERN, [META + "clientInfo"]: CLIENT, [META + "clientCapabilities"]: {} } });
const LEGACY_OPEN = { protocolVersion: LEGACY, capabilities: {}, clientInfo: CLIENT };
/* How long a stdio server may stay silent on server/discover before initialize is sent after it. */
const PROBE_WAIT = 10000;

/* Whether the answer to server/discover - a result, or the JSON-RPC error - comes from a server of the new era.
   No single error code means "old": old servers refuse an unknown method each in their own way. */
function isModern(entry, result, rpc) {
  const versions = result && Array.isArray(result.supportedVersions) ? result.supportedVersions
    : rpc && rpc.code === -32022 ? rpc.data && rpc.data.supported || [] : null;
  if (versions) {
    if (versions.includes(MODERN)) return true;
    if (versions.some(version => LEGACY_VERSIONS.includes(version))) return false;
    throw new Error("MCP server " + entry.name + " speaks MCP " + (versions.join(", ") || "of an unnamed version") + "; VERTEX speaks " + [MODERN, ...LEGACY_VERSIONS].join(", ") + ".");
  }
  // HeaderMismatch and MissingRequiredClientCapability: a new server that refuses this request.
  if (rpc && (rpc.code === -32020 || rpc.code === -32021)) throw rpcError(entry, rpc);
  return false;
}
function rpcError(entry, rpc) {
  return Object.assign(new Error("MCP server " + entry.name + ": " + (rpc.message || JSON.stringify(rpc))), { rpc });
}

/* REQUEST in the new era: _meta on every request, and only a finished result is an answer. */
function modernRequest(entry, request) {
  return async (method, params, ms) => {
    let state = {};
    for (let turn = 0; turn < 10; turn++) {
      const result = await request(method, modernParams({ ...params, ...state }), ms);
      const type = result && result.resultType || "complete";
      if (type === "complete") return result;
      if (type !== "input_required") throw new Error("MCP server " + entry.name + " answered " + method + " with an unknown result type: " + type + ".");
      const asked = Object.values(result.inputRequests || {}).map(r => r && r.method).filter(Boolean);
      if (asked.length || result.requestState === undefined) throw new Error("MCP server " + entry.name + " asks for input VERTEX cannot give to finish " + method + (asked.length ? " (" + asked.join(", ") + ")" : "") + ".");
      // No question, only a state to hand back: the server wants the same request once more.
      state = { requestState: result.requestState };
    }
    throw new Error("MCP server " + entry.name + " did not finish " + method + " after 10 requests.");
  };
}

/* One stdio MCP server: newline-delimited JSON-RPC. */
function startClient(entry, env, timeoutMs, cleanup, cwd) {
  const win = process.platform === "win32";
  // npx and other .cmd launchers need a shell on Windows; arguments come from settings, not from SAP.
  const quote = part => /^[\w@.\/:=,+-]+$/.test(part) ? part : '"' + String(part).replace(/"/g, '\\"') + '"';
  // An empty folder of VERTEX's own: a server that reads ./.env or ./.vsp.json finds none of the user's there.
  const where = cwd ? { cwd } : {};
  const child = win
    ? spawn([entry.command, ...(entry.args || [])].map(quote).join(" "), { env, shell: true, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], ...where })
    : spawn(entry.command, entry.args || [], { env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], ...where });
  const pending = new Map();
  let nextId = 1, buffer = "", stderr = "", exited = null;
  const failAll = error => { for (const p of pending.values()) p.reject(error); pending.clear(); };
  const exitError = () => {
    const tail = stderr.trim().split(/\r?\n/).slice(-8).join("\n");
    const missing = /not recognized|ENOENT|command not found/i.test(tail + " " + (exited && exited.message || ""));
    return new Error("MCP server " + entry.name + " " + (missing
      ? "could not be started: " + entry.command + " or one of its required executables was not found. Check the Node.js/npm/npx installation and the MCP process PATH."
      : "stopped" + (exited && exited.code !== undefined ? " (exit code " + exited.code + ")" : "") + (tail ? ":\n" + tail : ".")));
  };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", chunk => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch (_) { continue; }
      if (message.id === undefined || !pending.has(message.id)) continue;
      const p = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) p.reject(rpcError(entry, message.error));
      else p.resolve(message.result);
    }
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-8000); });
  child.on("error", error => { exited = { message: error.message }; failAll(exitError()); });
  child.on("exit", code => { exited = exited || { code }; failAll(exitError()); if (cleanup) cleanup(); });
  const send = message => child.stdin.write(JSON.stringify(message) + "\n");
  const request = (method, params, ms) => {
    if (exited) return Promise.reject(exitError());
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error("MCP server " + entry.name + " did not answer " + method + " within " + Math.round((ms || timeoutMs) / 1000) + " s.")); }, ms || timeoutMs);
      pending.set(id, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
      send({ jsonrpc: "2.0", id, method, params: params || {} });
    });
  };
  let ask = request;
  return {
    async open() {
      // The first start may download the package through npx: allow it time.
      const first = Math.max(timeoutMs, 180000);
      const settle = promise => promise.then(result => ({ result }), error => ({ error }));
      const probe = settle(request("server/discover", modernParams(), first));
      let timer;
      let found = await Promise.race([probe, new Promise(resolve => { timer = setTimeout(resolve, PROBE_WAIT); })]);
      clearTimeout(timer);
      // Silence is a package still downloading or an old server that ignores what it does not know. initialize goes
      // after the question on the same pipe, and the first of the two to be answered tells which it was.
      const init = found ? null : settle(request("initialize", LEGACY_OPEN, first));
      if (!found) {
        const answer = await Promise.race([probe, init.then(init => ({ init }))]);
        found = !answer.init ? answer : answer.init.error ? await probe : { silent: true };
      }
      if (exited) throw exitError();
      if (isModern(entry, found.result, found.error && found.error.rpc)) {
        ask = modernRequest(entry, request);
        return opened(found.result || await ask("server/discover"), await listTools(ask));
      }
      const answer = await (init || settle(request("initialize", LEGACY_OPEN, first)));
      if (answer.error) throw answer.error;
      send({ jsonrpc: "2.0", method: "notifications/initialized" });
      return opened(answer.result, await listTools(request));
    },
    call: (name, args) => ask("tools/call", { name, arguments: args || {} },
      entry.name === SAP_GUI && name === "sap_run_report" && !args?.screen_only ? 3600000
        : entry.name === SAP_GUI && name === "flow" ? Math.max(timeoutMs, 600000) : timeoutMs),
    alive: () => !exited,
    stop() { exited = exited || { code: "stopped" }; failAll(new Error("MCP server " + entry.name + " was stopped.")); try { child.kill(); } catch (_) { } if (cleanup) cleanup(); }
  };
}

/* Every page of a server's tools/list, and what VERTEX keeps of its initialize or server/discover answer: the same for both transports. */
async function listTools(request) {
  const tools = [];
  let cursor;
  do {
    const page = await request("tools/list", cursor ? { cursor } : {});
    tools.push(...(page.tools || []));
    cursor = page.nextCursor;
  } while (cursor);
  return tools;
}
const opened = (init, tools) => {
  const info = init && (init.serverInfo || init._meta && init._meta[META + "serverInfo"]);
  return { instructions: init && init.instructions || "", tools, version: String(info && info.version || "") };
};

/* The arguments a tool's schema wants repeated as HTTP headers (x-mcp-header): [{ header, path }]. An annotation the
   specification does not allow makes the whole tool invalid, and this throws with the reason. */
function headerArguments(schema) {
  const found = [], names = new Set();
  const walk = (node, path) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(item => walk(item, null)); return; }
    if (Object.hasOwn(node, "x-mcp-header")) {
      const name = node["x-mcp-header"];
      if (!path || !path.length) throw new Error("x-mcp-header stands where no argument is reached directly");
      if (typeof name !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) throw new Error("x-mcp-header is not a header name: " + JSON.stringify(name));
      if (!["string", "integer", "boolean"].includes(node.type)) throw new Error("x-mcp-header " + name + " is on an argument of type " + JSON.stringify(node.type));
      if (names.has(name.toLowerCase())) throw new Error("x-mcp-header " + name + " is used twice");
      names.add(name.toLowerCase());
      found.push({ header: "Mcp-Param-" + name, path });
    }
    for (const [key, value] of Object.entries(node)) {
      if (["enum", "const", "default", "examples"].includes(key)) continue;
      if (["properties", "patternProperties", "$defs", "definitions", "dependentSchemas"].includes(key) && value && typeof value === "object")
        for (const [name, part] of Object.entries(value)) walk(part, key === "properties" && path ? [...path, name] : null);
      else walk(value, null);
    }
  };
  walk(schema, []);
  return found;
}
/* A header carries visible ASCII only; anything else travels as Base64 in the specification's own wrapping. */
function headerValue(value) {
  const text = String(value);
  return /^[\x20-\x7e\t]*$/.test(text) && text.trim() === text && !/^=\?base64\?.*\?=$/.test(text) ? text
    : "=?base64?" + Buffer.from(text, "utf8").toString("base64") + "?=";
}

/* One MCP server over Streamable HTTP that something else already runs (SAP's ADT MCP Server): each request is a
   POST, answered as JSON or as an event stream whose last data line is the answer; the session id a server of the
   old era hands out goes with every later request. entry.notRunning explains what to switch on when nothing listens. */
function startHttpClient(entry, timeoutMs) {
  let session = null, stopped = false, nextId = 1, modern = false, headerArgs = new Map();
  const post = async (message, ms) => {
    if (stopped) throw new Error("MCP server " + entry.name + " was stopped.");
    const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(entry.headers || {}) };
    const params = message.params || {};
    // The request itself says its era: server/discover goes out before the era of the server is known.
    const version = params._meta && params._meta[META + "protocolVersion"];
    if (version) {
      headers["MCP-Protocol-Version"] = version;
      headers["Mcp-Method"] = message.method;
      if (message.method === "tools/call") {
        headers["Mcp-Name"] = headerValue(params.name);
        for (const { header, path } of headerArgs.get(params.name) || []) {
          const value = path.reduce((part, key) => part === undefined || part === null ? undefined : part[key], params.arguments);
          if (value !== undefined && value !== null) headers[header] = headerValue(value);
        }
      }
    } else if (session) headers["Mcp-Session-Id"] = session;
    let response;
    try {
      response = await fetch(entry.url, { method: "POST", headers, body: JSON.stringify(message), signal: AbortSignal.timeout(ms || timeoutMs) });
    } catch (error) {
      if (error.name === "TimeoutError") throw new Error("MCP server " + entry.name + " did not answer " + message.method + " within " + Math.round((ms || timeoutMs) / 1000) + " s.");
      throw new Error("MCP server " + entry.name + " does not answer at " + entry.url + "." + (entry.notRunning ? " " + entry.notRunning : "") + "\nDetails: " + (error.cause && error.cause.code || error.message));
    }
    if (!version && response.headers.get("mcp-session-id")) session = response.headers.get("mcp-session-id");
    const text = await response.text();
    if (response.status === 401 || response.status === 403) throw new Error("MCP server " + entry.name + " refused the token (HTTP " + response.status + ")." + (entry.notRunning ? " " + entry.notRunning : ""));
    if (!response.ok) {
      let rpc = null;
      try { rpc = JSON.parse(text).error || null; } catch (_) { /* Not a JSON-RPC answer: the status is all there is. */ }
      throw Object.assign(new Error("MCP server " + entry.name + " answered HTTP " + response.status + (text ? ": " + text.slice(0, 300) : ".")), { answered: true, rpc });
    }
    if (message.id === undefined) return null;
    const body = /event-stream/.test(response.headers.get("content-type") || "")
      ? text.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).filter(Boolean).pop()
      : text;
    let answer;
    try { answer = body ? JSON.parse(body) : null; }
    catch (error) { throw Object.assign(new Error("MCP server " + entry.name + " did not answer " + message.method + " in JSON: " + error.message), { answered: true }); }
    if (!answer) throw Object.assign(new Error("MCP server " + entry.name + " sent no answer to " + message.method + "."), { answered: true });
    if (answer.error) throw Object.assign(rpcError(entry, answer.error), { answered: true });
    return answer.result;
  };
  const request = (method, params, ms) => post({ jsonrpc: "2.0", id: nextId++, method, params: params || {} }, ms);
  const ask = modernRequest(entry, request);
  const modernTools = async () => {
    const args = new Map();
    const tools = (await listTools(ask)).filter(tool => {
      try { args.set(tool.name, headerArguments(tool.inputSchema)); return true; }
      catch (error) { console.warn("VERTEX: tool " + tool.name + " of MCP server " + entry.name + " is left out: " + error.message + "."); return false; }
    });
    headerArgs = args;
    return tools;
  };
  return {
    async open() {
      let found = null, refused = null;
      try { found = await request("server/discover", modernParams()); }
      // Not reached, too slow or a refused token says nothing about the era; any other refusal does.
      catch (error) { if (!error.answered) throw error; refused = error; }
      modern = isModern(entry, found, refused && refused.rpc);
      if (modern) return opened(found || await ask("server/discover"), await modernTools());
      const init = await request("initialize", LEGACY_OPEN);
      await post({ jsonrpc: "2.0", method: "notifications/initialized" });
      return opened(init, await listTools(request));
    },
    async call(name, args) {
      const params = { name, arguments: args || {} };
      if (!modern) return request("tools/call", params);
      try { return await ask("tools/call", params); }
      catch (error) {
        // HeaderMismatch: the tool's schema has changed since it was listed. The server ran nothing.
        if (!error.rpc || error.rpc.code !== -32020) throw error;
        await modernTools();
        return ask("tools/call", params);
      }
    },
    alive: () => !stopped,
    stop() { stopped = true; }
  };
}

/* A .env line value: single quotes keep it literal, double quotes when it holds a single quote. */
function envValue(key, value) {
  const text = String(value);
  if (/[\r\n]/.test(text)) throw new Error(key + " has a line break and cannot be written to a .env file.");
  if (!text.includes("'")) return "'" + text + "'";
  if (!text.includes('"')) return '"' + text + '"';
  throw new Error(key + " holds both quote characters and cannot be written to a .env file.");
}

/* A server that reads its connection only from a file (envFile) gets one in VERTEX's own storage, for as long as
   it runs: written readable by the user only, deleted when the server stops, and leftovers of a crash removed
   at the next start. */
function envFolder(storage) { return path.join(storage, "mcp-env"); }
function clearEnvFiles(storage) {
  if (!storage) return;
  let names = [];
  try { names = fs.readdirSync(envFolder(storage)); } catch (_) { return; }
  for (const name of names) if (/\.env$/.test(name)) { try { fs.unlinkSync(path.join(envFolder(storage), name)); } catch (_) { } }
}
function writeEnvFile(storage, serverName, lines) {
  if (!storage) throw new Error("MCP server " + serverName + " needs a .env file, and VERTEX has no storage folder to write it in.");
  fs.mkdirSync(envFolder(storage), { recursive: true });
  const file = path.join(envFolder(storage), serverName.replace(/[^\w-]/g, "_") + "-" + crypto.randomBytes(6).toString("hex") + ".env");
  fs.writeFileSync(file, Object.entries(lines).map(([k, v]) => k + "=" + envValue(k, v)).join("\n") + "\n", { mode: 0o600 });
  return file;
}

function fill(value, values) {
  return String(value).replace(/\$\{(\w+)\}/g, (all, key) => Object.hasOwn(values, key) ? values[key] : all);
}

/* The SAP Logon entry that opens SYSTEM, for a server that drives SAP GUI: the same host, and the same instance where
   the system names one. No entry, or entries of different instances, is an error - another entry would be logged on
   to with this system's password. */
function logonName(system, files) {
  const rfc = system.rfc || {}, hosts = [rfc.ashost, rfc.mshost, new URL(system.url).hostname].filter(Boolean).map(host => host.toLowerCase());
  const found = landscape(files).systems.filter(entry => hosts.includes(entry.host.toLowerCase())
    && (!rfc.sysnr || !entry.instance || entry.instance === String(rfc.sysnr)));
  if (!found.length) throw new Error("SAP Logon has no entry for " + system.name + " (" + hosts[0] + (rfc.sysnr ? ", instance " + rfc.sysnr : "") + ").");
  if (new Set(found.map(entry => entry.id + "|" + entry.instance)).size > 1) {
    throw new Error("SAP Logon has several entries for " + system.name + " (" + hosts[0] + "): " + found.map(entry => entry.title).join(", ") + ". Set rfc.sysnr of the system in vertex.systems.");
  }
  const marks = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
  return found[0].title.replace(/&(amp|lt|gt|quot|apos);/g, (_, mark) => marks[mark]);
}

/* An npm package spec in a server's command line: name@version, scoped names included. */
function npmSpec(arg) {
  const m = /^(@[^@/\s]+\/[^@\s]+|[^@\s/][^@\s]*)@(\d[^\s]*)$/.exec(String(arg));
  return m ? { name: m[1], version: m[2] } : null;
}

async function latestOnNpm(name) {
  const response = await fetch("https://registry.npmjs.org/" + name.replace("/", "%2F") + "/latest", { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("npm answered HTTP " + response.status + " for " + name + ".");
  const body = await response.json();
  if (!body || typeof body.version !== "string") throw new Error("npm sent no version for " + name + ".");
  return body.version;
}

const PACKAGE_RULE = " Before create_package for a package whose name starts with Z, Y or a /namespace/, always pass softwareComponent: the default LOCAL is refused by SAP (TR/462)."
  + " Unless the user named them, find the software component (DLVUNIT) and transport layer (PDEVCLASS) of the parent package or of similar customer packages in TDEVC with an available read-only tool."
  + " If the packages disagree, none is found or nothing can read them, ask the user; also ask for a transport request when one is needed. Never rename the package to a $ name to get around this. Packages starting with $ keep LOCAL.";

// Refused before SAP is reached; the wording is the one MCP servers use, so the orchestrator counts it as such.
const refuse = (name, why) => { throw new Error("Invalid arguments for " + name + ": " + why); };
const isRequest = id => /^[A-Z0-9]{3}K\d{6,}$/i.test(String(id || ""));
/* What the model gets wrong in a call to an external server, put right or refused before the call.
   system: the active system's name; parentOf(id) answers the request a transport task belongs to, or "";
   conversation: { user, answer }, what the user wrote lately and the last answer. Returns { args, note }. */
async function checkedArgs(tool, args, { system, parentOf, conversation }) {
  const name = tool.name, properties = tool.inputSchema?.properties;
  let out = { ...(args || {}) }, note = "";
  // VERTEX's own tools take system, a server works on the one it was started for.
  if (typeof out.system === "string" && properties && !properties.system && system) {
    if (out.system.trim().toUpperCase() !== system.toUpperCase())
      refuse(name, "it works only on the active system " + system + ", not " + out.system + ". Ask the user to switch the system.");
    delete out.system;
  }
  if (name === "SAPManage" && out.action === "create_package" && /^[ZY/]/i.test(String(out.name || "").trim())
      && /^(LOCAL)?$/i.test(String(out.softwareComponent || "").trim()))
    refuse(name, "SAP refuses software component LOCAL for " + out.name + ". Pass softwareComponent and, when transported, transportLayer, read from TDEVC for similar packages, or ask the user.");
  if (name === "SAPWrite" && /^(batch_)?create$/.test(out.action || "")) {
    const objects = Array.isArray(out.objects) && out.objects.length ? out.objects : [out];
    // A function module takes its group's package.
    const local = objects.some(o => o?.type !== "FUNC" && /^(\$TMP)?$/i.test(String(o?.package || out.package || "").trim()));
    const word = /\bTMP\b|тмп|\blocal (?:package|object)|локальн\S* (?:пакет|объект)/i;
    if (local && conversation && !word.test(conversation.user) && !word.test(conversation.answer))
      refuse(name, "the user has not agreed to the local package $TMP. Do not retry: ask whether to create the objects in $TMP or in which other package, naming $TMP in the question.");
  }
  // SAP wants the request where a model often has the task's number.
  const resolve = async id => {
    const parent = isRequest(id) ? await parentOf(String(id).toUpperCase()) : "";
    if (parent) note = "VERTEX used request " + parent + ": " + id + " is a task in it.";
    return parent || id;
  };
  if (["SAPManage", "SAPWrite"].includes(name)) {
    if (out.transport) out.transport = await resolve(out.transport);
    if (Array.isArray(out.objects)) out.objects = await Promise.all(out.objects.map(async o => o?.transport ? { ...o, transport: await resolve(o.transport) } : o));
  } else if (name === "SAPTransport" && out.action === "get" && out.id) out.id = await resolve(out.id);
  return { args: out, note };
}

/* catalog keeps, per server, the version and tool list read the last time it started: { get(), update(value) }.
   fetchLatest(name) answers the newest version npm has of a package. */
function create({ platform = process.platform, vscode, active, password, storage, catalog = null, access = null, fetchLatest = latestOnNpm, importDebugBlock, importDebugRun, adtSystems = () => [], logonFiles = landscapeFiles }) {
  clearEnvFiles(storage);
  const runs = new Map();       // server name -> { key, name, note, client, instructions, tools, version }
  const starting = new Map();   // server name -> { key, promise } while it starts
  const config = () => vscode.workspace.getConfiguration("vertex.chat");

  /* What a server may change in SAP is answered once per server AND per system and client, not once for good: the
     same server against a sandbox and against a production system are two different permissions. The answers live
     in a map, server|system|client -> value; the vertex.chat.*Access setting stays as the default for a triple
     nobody has answered yet, which is also what Settings shows. */
  const accessStore = access || { get: () => ({}), update: async () => {} };
  const accessKey = serverName => {
    let chosen;
    try { chosen = active(); } catch (_) { return null; }
    if (!chosen || chosen.error || !chosen.system) return null;
    return serverName + "|" + (chosen.system.name || "") + "|" + (chosen.system.client || "");
  };
  const storedAccess = (serverName, setting) => {
    const key = accessKey(serverName);
    const saved = key && (accessStore.get() || {})[key];
    return saved && typeof saved[setting] === "string" ? saved[setting] : null;
  };
  const accessValue = (serverName, setting) => storedAccess(serverName, setting) || String(config().get(setting, "read-only"));
  /** True when this system and client have already answered every write question this server asks. */
  const accessRemembered = serverName => {
    const asked = writeOptions(serverName);
    return asked.length > 0 && asked.every(option => storedAccess(serverName, option.setting));
  };
  // A setting that is not a list names no servers; picking one then fails loudly in prepare().
  // SAP GUI DIAG works in SAP GUI windows as GUI<->ABAP Script does, and needs no SAP system in VERTEX either.
  const guiMode = name => name === SAP_GUI || name === SAP_GUI_DIAG;
  // Where GUI<->ABAP Script runs on this computer: SAP GUI for Windows, or SAP GUI for Java on macOS.
  const guiHost = platform === "win32" || platform === "darwin";
  const servers = () => {
    const settings = config();
    const configured = settings.get("mcpServers");
    const list = (Array.isArray(configured) ? configured : []).filter(s => s && s.name && (s.command || s.url) && s.name !== VERTEX && s.name !== ORCHESTRATOR);
    const defaults = settings.inspect?.("mcpServers")?.defaultValue || [];
    return list.concat(defaults.filter(s => (guiMode(s.name) || s.name === SAP_GUI_DIAG) && !list.some(entry => entry.name === s.name)))
      .filter(s => !guiMode(s.name) || s.url || guiHost)
      .filter(s => s.name !== SAP_GUI_DIAG || platform === "win32");
  };
  const guiOnly = () => {
    if (guiHost && !servers().some(server => guiMode(server.name))) return false;
    try { const chosen = active(); return !chosen || !!chosen.error || !chosen.system; }
    catch (_) { return true; }
  };
  /* What the user switched off in VERTEX: MCP Servers (vertex.chat.mcpConfig): a whole server, or single tools of one.
     A tool a server adds later is on. What is off is neither offered nor run. */
  const switches = () => { const value = config().get("mcpConfig"); return value && typeof value === "object" ? value : {}; };
  const serverOn = name => !switches()[name]?.off;
  const toolOn = (name, tool) => !(switches()[name]?.hidden || []).includes(tool);
  async function saveSwitches(values) {
    const all = { ...switches() }, known = new Set(servers().map(s => s.name));
    for (const [name, value] of Object.entries(values || {})) {
      if (!known.has(name)) throw new Error("No MCP server " + name + " is configured.");
      if (value.off && name === selected()) throw new Error(name + " is in use. Pick another MCP server in the VERTEX panel first.");
      // No list: the window has not read this server's tools, so what is saved for them stays.
      const hidden = [...new Set((value.hidden || switches()[name]?.hidden || []).map(String))];
      if (value.off || hidden.length) all[name] = { ...(value.off ? { off: true } : {}), ...(hidden.length ? { hidden } : {}) };
      else delete all[name];
    }
    await config().update("mcpConfig", all, vscode.ConfigurationTarget.Global);
    for (const [name, run] of runs) if (all[name]?.off) { run.client.stop(); runs.delete(name); dropEnabled(name); }
  }
  const guiChoices = () => servers().map(s => s.name).filter(name => guiMode(name) && serverOn(name));
  const selected = () => {
    const saved = String(config().get("mcpServer", VERTEX) || VERTEX);
    const unavailable = !guiHost && !servers().some(server => guiMode(server.name));
    if (!guiOnly()) return unavailable && guiMode(saved) ? VERTEX : saved;
    if (unavailable) return VERTEX;
    // Switched off, it stays selected and its start says that it is switched off.
    return saved === ORCHESTRATOR || saved === SAP_GUI_DIAG && servers().some(server => server.name === saved) ? saved : SAP_GUI;
  };
  // What the VERTEX panel offers, in its order: VERTEX first, the orchestrator last.
  /* Further SAP GUI servers: entries marked sapGui. They start with the active system, so none without one. */
  const otherGui = () => guiOnly() ? [] : servers().filter(s => s.sapGui === true && !guiMode(s.name) && serverOn(s.name));
  /* What works with the SAP context off: the SAP GUI servers and the orchestrator. selected is empty when the picked
     server needs SAP, so the panel does not show a server the request will not use. */
  const withoutSap = () => {
    const offered = [...guiChoices(), ...otherGui().map(s => s.name)], saved = String(config().get("mcpServer", VERTEX) || VERTEX);
    if (offered.length || guiHost) offered.push(ORCHESTRATOR);
    return { servers: offered, selected: offered.includes(saved) ? saved : "" };
  };
  const choices = () => guiOnly() ? withoutSap().servers : [VERTEX, ...servers().map(s => s.name).filter(serverOn), ORCHESTRATOR];

  /* Versions the user updated to (vertex.chat.mcpVersions, package -> version) replace the ones a server's
     command line names. */
  const versions = () => { const v = config().get("mcpVersions"); return v && typeof v === "object" ? v : {}; };
  const pinned = arg => { const spec = npmSpec(arg); const own = spec && versions()[spec.name]; return own ? spec.name + "@" + own : arg; };
  // The npm packages a server runs, with the version it runs now.
  function packagesOf(entry) {
    if (entry.url) return [];
    const abapAdtPackage = ABAP_ADT_ACCESS[config().get("abapAdtAccess", "read-only")] || ABAP_ADT_ACCESS["read-only"];
    return (entry.args || []).map(a => npmSpec(pinned(fill(a, { abapAdtPackage })))).filter(Boolean);
  }
  /* Whether npx will download server NAME's package on its next start: true when a package it runs is not in npx's
     cache at that version. npx keeps each install in <npm cache>/_npx/<hash>/node_modules; that layout is npm's,
     not documented, so a cache it no longer matches reads as not installed - the install scene, nothing worse.
     A server reached by URL or run from its own executable never installs here. */
  function needsInstall(name) {
    const entry = servers().find(s => s.name === name);
    if (!entry || entry.command !== "npx") return false;
    const cache = process.env.npm_config_cache
      || (process.platform === "win32" && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "npm-cache") : path.join(require("os").homedir(), ".npm"));
    let dirs = [];
    try { dirs = fs.readdirSync(path.join(cache, "_npx")); } catch (_) { return true; }
    const have = spec => dirs.some(dir => {
      try { return JSON.parse(fs.readFileSync(path.join(cache, "_npx", dir, "node_modules", ...spec.name.split("/"), "package.json"), "utf8")).version === spec.version; }
      catch (_) { return false; }
    });
    return packagesOf(entry).some(spec => !have(spec));
  }

  function startsFromExe(name) {
    const entry = servers().find(server => server.name === name);
    if (!entry?.command || entry.url) return false;
    const command = fill(entry.command, {
      sapGuiMcpPath: config().get("sapGuiMcpPath", "sap-gui-mcp.exe"),
      vspPath: config().get("vspPath", "vsp")
    });
    return /\.exe$/i.test(command.trim().replace(/^"|"$/g, ""));
  }
  const startInfo = name => ({ name, installing: needsInstall(name), animate: !startsFromExe(name) });
  const stored = () => { const value = catalog && catalog.get(); return value && typeof value === "object" ? value : {}; };
  async function remember(name, opened) {
    if (!catalog) return;
    /* description stays the short line the catalog and the orchestrator read. The Tools window builds a form from
       the tool's own schema and shows what the server wrote about it, so both are kept beside it, unshortened. */
    const tools = (opened.tools || []).map(t => ({ name: t.name, description: String(t.description || "").split(/\n\s*\n/)[0].slice(0, 400),
      readOnly: !!(t.annotations && t.annotations.readOnlyHint),
      about: String(t.description || ""), inputSchema: t.inputSchema || null }));
    await catalog.update({ ...stored(), [name]: { version: opened.version || "", tools, savedAt: new Date().toISOString() } });
  }

  // Stops every server VERTEX started: when the extension ends.
  function stop() { diagTurn++; releaseDiagRouter(); for (const run of runs.values()) run.client.stop(); runs.clear(); enabled.clear(); }

  /* How to reach ENTRY: the key that says whether a running copy still fits, and how to start one. A server
     reached by URL (SAP's ADT MCP Server) runs on its own and logs on with its own systems, so VERTEX hands over
     no system or password; ${adtMcpPort} and ${adtMcpToken} come from the settings SAP's ABAP Development Tools
     keep. A server VERTEX starts gets the active system and its kept password. */
  function plan(entry) {
    const name = entry.name;
    if (entry.url) {
      const adt = vscode.workspace.getConfiguration("adt");
      const values = { adtMcpPort: String(adt.get("mcpServer.port", 2236)), adtMcpToken: String(adt.get("mcpServer.token", "") || "") };
      const resolved = { ...entry, url: fill(entry.url, values),
        headers: Object.fromEntries(Object.entries(entry.headers || {}).map(([k, v]) => [k, fill(v, values)])) };
      return { key: JSON.stringify([resolved]), async start() {
        const client = startHttpClient(resolved, 120000);
        return { client, ...(await client.open()) };
      } };
    }
    if (name === SAP_GUI_DIAG && !entry.url && String(entry.command || "").includes("${vertexDiagServer}")) {
      // VERTEX's own server, run with the Node.js inside VS Code; it starts the DIAG router when none runs.
      const resolved = { ...entry, command: process.execPath, args: [DIAG_SERVER],
        env: { ELECTRON_RUN_AS_NODE: "1", VERTEX_DIAG_PORT: String(config().get("sapGuiDiagPort", 3296)),
          VERTEX_DIAG_RESTART: String(config().get("sapGuiDiagRestart", false) === true), ...entry.env } };
      return { key: JSON.stringify(resolved), async start() {
        // A step that records a whole block may take minutes.
        const client = startClient(resolved, { ...process.env, ...resolved.env }, 300000);
        try { return { client, ...(await client.open()) }; } catch (error) { client.stop(); throw error; }
      } };
    }
    if (guiMode(name)) {
      if (!guiHost) throw new Error(name + " requires SAP GUI for Windows, or SAP GUI for Java on macOS.");
      const script = { SMD_MCP_SCRIPT: config().get("sapGuiMcpScript", "Z_SMART_DEBUGGER_MCP") };
      // On macOS the default entry runs VERTEX's own server with the Node.js inside VS Code; an entry with its own command keeps it.
      const java = platform === "darwin" && String(entry.command || "").includes("${sapGuiMcpPath}");
      const resolved = java
        ? { ...entry, command: process.execPath, args: [JAVA_SERVER], env: { ...script, ELECTRON_RUN_AS_NODE: "1", ...entry.env } }
        : { ...entry, command: fill(entry.command, { sapGuiMcpPath: config().get("sapGuiMcpPath", "sap-gui-mcp.exe") }),
          env: { ...script, ...entry.env }, pathSetting: "vertex.chat.sapGuiMcpPath" };
      return { key: JSON.stringify(resolved), async start() {
        const env = { ...process.env, ...resolved.env };
        if (!commandExists(resolved.command, env)) throw missingCommand(resolved);
        // Full report recordings get a longer wait than screen operations.
        const client = startClient(resolved, env, 300000);
        try { return { client, ...(await client.open()) }; } catch (error) { client.stop(); throw error; }
      } };
    }
    const chosen = active();
    if (chosen.error) throw new Error(chosen.error);
    const system = chosen.system;
    if (system.authType !== "basic") throw new Error("MCP server " + name + " needs a user and password, and " + system.name + " logs on with SNC. Use VERTEX's own tools for this system.");
    const access = ACCESS[accessValue(name, "arc1Access")] || ACCESS["read-only"];
    const abapAdtPackage = ABAP_ADT_ACCESS[accessValue(name, "abapAdtAccess")] || ABAP_ADT_ACCESS["read-only"];
    const vsp = VSP_ACCESS[accessValue(name, "vspAccess")] || VSP_ACCESS["read-only"];
    const vspPath = String(config().get("vspPath", "vsp") || "vsp");
    return { key: JSON.stringify([entry, system.name, system.url, system.client, system.user, access, abapAdtPackage, vsp, vspPath]), async start() {
      const pw = await password(system);
      if (!pw) throw new Error("No password was entered for " + system.name + ", so MCP server " + name + " was not started.");
      const values = { sapUrl: system.url, sapUser: system.user, sapPassword: pw, sapClient: system.client || "",
        sapInsecure: system.allowInsecureCertificate ? "true" : "false",
        tlsRejectUnauthorized: system.allowInsecureCertificate ? "0" : "1",
        arc1AllowWrites: access.allowWrites, arc1AllowTransportWrites: access.allowTransportWrites,
        arc1AllowedPackages: access.allowedPackages, arc1AllowDataPreview: access.allowDataPreview, arc1AllowFreeSql: access.allowFreeSql, arc1AllowGitWrites: access.allowGitWrites, abapAdtPackage,
        vspReadOnly: vsp.readOnly, vspTransports: vsp.transports, vspPath };
      if (Object.values(entry.env || {}).some(v => String(v).includes("${sapLogonName}"))) values.sapLogonName = logonName(system, logonFiles());
      let env = { ...process.env };
      for (const [k, v] of Object.entries(entry.env || {})) env[k] = fill(v, values);
      env = require("./assistant").nodeEnv(env);
      let envFile = null;
      if (entry.envFile) {
        const lines = {};
        for (const [k, v] of Object.entries(entry.envFile)) lines[k] = fill(v, values);
        envFile = writeEnvFile(storage, name, lines);
        values.envFile = envFile;
      }
      const removeEnvFile = () => { if (envFile) { try { fs.unlinkSync(envFile); } catch (_) { } envFile = null; } };
      const resolved = { ...entry, command: fill(entry.command, values), args: (entry.args || []).map(a => pinned(fill(a, values))),
        ...(/\$\{vspPath\}/.test(entry.command) ? { pathSetting: "vertex.chat.vspPath" } : {}) };
      if (!commandExists(resolved.command, env)) { removeEnvFile(); throw missingCommand(resolved); }
      let cwd;
      if (storage) { cwd = path.join(storage, "mcp-run"); fs.mkdirSync(cwd, { recursive: true }); }
      const client = startClient(resolved, env, 120000, removeEnvFile, cwd);
      try { return { client, ...(await client.open()) }; } catch (error) { client.stop(); throw error; }
    } };
  }

  /* Server NAME running for the active system: the copy already running when it still fits (same entry, system,
     user, access), started otherwise. A started server stays up for the VS Code session, whether it was chosen in
     the panel or a toolset of it was enabled, so switching back to it does not start it again. */
  async function ensure(name) {
    const entry = servers().find(s => s.name === name);
    if (!entry) throw new Error("MCP server " + name + " is not in vertex.chat.mcpServers. Pick a server in the VERTEX panel.");
    if (!serverOn(name)) throw new Error("MCP server " + name + " is switched off in VERTEX: MCP Servers.");
    const { key, start } = plan(entry);
    const run = runs.get(name);
    if (run && run.key === key && run.client.alive()) return run;
    const pending = starting.get(name);
    if (pending && pending.key === key) return pending.promise;
    if (run) { run.client.stop(); runs.delete(name); dropEnabled(name); }
    const promise = (async () => {
      const started = { key, name, note: entry.note || "", ...(await start()) };
      await remember(name, started);
      // The switched-on tools, read at each use: a tool switched off while the server runs is gone at once.
      const allTools = started.tools;
      Object.defineProperty(started, "allTools", { value: allTools });
      Object.defineProperty(started, "tools", { get: () => allTools.filter(tool => toolOn(name, tool.name)) });
      runs.set(name, started);
      return started;
    })();
    starting.set(name, { key, promise });
    try { return await promise; } finally { if (starting.get(name) && starting.get(name).key === key) starting.delete(name); }
  }

  /* The chosen server for the active system, started when needed; null for VERTEX's own tools. */
  /** Whether this server is up right now - a scene for a start that is not happening would be a lie. */
  function isRunning(name) {
    const run = runs.get(name);
    return !!(run && run.client && run.client.alive());
  }

  /* VERTEX's DIAG router, when SAP GUI DIAG is the chosen server on Windows: started with VERTEX and when the server
     is chosen, not at the first tool call, since SAP GUI logs on through it before the chat asks anything. This window
     holds it while the server stays chosen, so it does not end for want of a SAP GUI connection. Resolves to null
     when it is not wanted here; a router that cannot be started rejects with the reason. */
  let diagHold = null, diagTurn = 0;
  function releaseDiagRouter() { if (diagHold) diagHold.release(); diagHold = null; }
  async function diagRouter(options = {}) {
    // A later call, or stop, decides instead of one still waiting for the router.
    const turn = ++diagTurn;
    const entry = servers().find(s => s.name === SAP_GUI_DIAG);
    if (platform !== "win32" || selected() !== SAP_GUI_DIAG || !serverOn(SAP_GUI_DIAG)
      || !entry || entry.url || !String(entry.command || "").includes("${vertexDiagServer}")) { releaseDiagRouter(); return null; }
    const { routerClient } = await import(require("url").pathToFileURL(path.join(__dirname, "sap-gui-diag", "router-client.mjs")).href);
    const held = await routerClient({ ...process.env, VERTEX_DIAG_PORT: String(config().get("sapGuiDiagPort", 3296)),
      VERTEX_DIAG_RESTART: String(config().get("sapGuiDiagRestart", false) === true) }).hold({ replace: options.replace === true });
    if (turn !== diagTurn) { held.release(); return null; }
    releaseDiagRouter();
    diagHold = held;
    return held.status;
  }

  async function prepare(options = {}) {
    const name = selected();
    if (name === VERTEX || name === ORCHESTRATOR) return null;
    const starting = !isRunning(name);
    if (starting) options.onStarting?.(startInfo(name));
    const run = await ensure(name);
    if (starting) options.onReady?.({ name, tools: run.tools.length });
    return run;
  }

  /* One tool of one server, run as the user asked for it in the Tools window - not through the chat: the server is
     started if it is not up, and the server's own answer is handed back untouched for the page to show. */
  /* What a SAP GUI debugger answer means for the replays, whoever asked - the chat or VERTEX Smart Debugger: the
     blocks of one recording are appended to one replay. ANSWER is the text for the chat, undefined when the answer
     goes to it as it came; STATE is the Smart Debugger state, SUMMARY that of a recorded block. */
  const legacyDebugRecordings = new WeakMap();
  const debuggerSessions = new WeakMap();
  async function debuggerAnswer(run, name, args, text, { orchestrator = false } = {}) {
    if (guiMode(run.name) && name === "smd_discover") {
      try { debuggerSessions.set(run, new Map(JSON.parse(text).debuggers.map(session => [session.id, session]))); }
      catch (_) { /* The original response is still returned. */ }
    }
    const stackFlow = name === "flow";
    // A search along a path records every stop it makes, as a step does.
    const recordingStep = stackFlow || name === "smd_path" || name === "smd_step" && ["F5", "F6", "F7", "F8", "F8_STEPS", "FAST", "RUN_TO"].includes(args.action);
    if (guiMode(run.name) && (name === "smd_start" || recordingStep)) {
      let block;
      try { block = JSON.parse(text); } catch (_) { /* Keep the original response. */ }
      const state = block?.state;
      const key = block?.session || `${args.connection}/${args.session}`;
      // The script's own ID keeps its steps, blocks and searches in one replay, whatever the server says of each.
      const own = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(state?.RECORDING_ID || "")) ? String(state.RECORDING_ID).toLowerCase() : "";
      if (state?.PROTOCOL === "smd-mcp/1" && block.recording_id) {
        // A block with its own start: the stack smd_start saw is not where the next step begins.
        const recording = legacyDebugRecordings.get(run)?.get(key);
        if (recording) delete recording.initialState;
      }
      if (state?.PROTOCOL === "smd-mcp/1" && !block.recording_id) {
        let sessions = legacyDebugRecordings.get(run);
        if (!sessions) legacyDebugRecordings.set(run, sessions = new Map());
        let recording = sessions.get(key);
        if (!recording || state.REVISION < recording.revision || name === "smd_start" && state.REVISION === 1 || own && recording.id !== own) {
          recording = { id: own || crypto.randomUUID(), program: state.RECORDING_PROGRAM || state.STACK?.[0]?.PROGRAM || state.MCP_TRACE?.[0]?.PROGRAM };
          sessions.set(key, recording);
        }
        if (name === "smd_start") recording.initialState = state;
        if (recordingStep && recording.initialState) {
          block.initial_state = recording.initialState;
          block.initial_stack = recording.initialState.STACK;
          delete recording.initialState;
        }
        recording.revision = state.REVISION;
        block.recording_id = recording.id;
        block.program = recording.program;
        if (state.STATUS === "ended") sessions.delete(key);
      }
      const flowArgs = state?.PROTOCOL === "smd-mcp/1" && state.STATUS === "stopped"
        && state.FLOW_SUPPORTED && Number.isInteger(state.REVISION) && state.REVISION >= 1
        ? { connection: args.connection, session: args.session, revision: state.REVISION }
        : undefined;
      if (name === "smd_start" && orchestrator && flowArgs) {
        return { answer: JSON.stringify({ ...JSON.parse(text), flow_args: flowArgs }), state };
      }
      if (recordingStep && state?.PROTOCOL === "smd-mcp/1") {
        const identity = debuggerSessions.get(run)?.get(block.session);
        block.system ||= identity?.system;
        block.client ||= identity?.client;
        if (stackFlow) {
          block.stack_flow = true;
          const summary = {
            status: state.STATUS, reason: state.REASON, revision: state.REVISION,
            flow_args: orchestrator ? flowArgs : undefined,
            stepsScanned: state.FLOW_STEPS, stackChanges: state.FLOW_CHANGES?.length || 0,
            location: state.STACK?.[0], recording: block.recording, recordingId: block.recording_id
          };
          if (importDebugBlock && state.STATUS !== "error") {
            try { summary.replay = await importDebugBlock(block); }
            catch (error) { summary.replayError = error.message; }
          }
          return { answer: "Flow block summary: " + JSON.stringify(summary), state, summary };
        }
        block.steps_only = args.action === "F8_STEPS";
        if (!state.MCP_TRACE?.length && state.STATUS === "stopped" && state.STACK?.[0]
          && state.REVISION > args.revision
          && (args.action === "FAST" && state.REASON === "continue" || args.action === "RUN_TO" && state.REASON === "run_to"
            || ["F5","F6","F7"].includes(args.action) && ["step","breakpoint"].includes(state.REASON))) {
          // A movement without a trace can only contribute its observed landing position.
          block = { ...block, state: { ...state, MCP_TRACE: [state.STACK[0]] } };
        }
        const summary = {
          status: state.STATUS, reason: state.REASON, revision: state.REVISION,
          positions: block.state.MCP_TRACE?.length, location: state.STACK?.[0],
          variables: state.VARIABLES?.slice(0, 40).map(({ NAME, VALUE }) =>
            ({ name: NAME, value: typeof VALUE === "string" ? VALUE.slice(0, 256) : VALUE })),
          recording: block.recording, recordingId: block.recording_id, historyTruncated: state.HISTORY_TRUNCATED
        };
        if (args.action === "F8_STEPS") {
          summary.maxStackDepth = (state.MCP_TRACE || []).reduce((depth, frame) => Math.max(depth, frame.STACKLEVEL || 0), 0);
          delete summary.variables;
        }
        if (importDebugBlock && block.state.MCP_TRACE?.length) {
          try { summary.replay = await importDebugBlock(block); }
          catch (error) { summary.replayError = error.message; }
        }
        if (name === "smd_path") {
          // The recording goes to the replay; the chat gets what the search says about it and where it stands.
          const { LOG, ...walk } = state.PATH || {};
          const { state: whole, ...rest } = JSON.parse(text);
          return { answer: JSON.stringify({ ...rest, recording_id: block.recording_id, ...summary,
            message: state.MESSAGE, path: walk }), state, summary };
        }
        if (args.action === "F8_STEPS") return { answer: "Rec steps block summary: " + JSON.stringify(summary), state, summary };
        if (args.action === "F8") return { answer: "F8 stop summary (variable previews): " + JSON.stringify(summary) + "\nFull F8 response:\n" + text, state, summary };
        return { answer: JSON.stringify({ ...JSON.parse(text), recording_id: block.recording_id,
          ...(summary.replay ? { replay: summary.replay } : {}),
          ...(summary.replayError ? { replayError: summary.replayError } : {}) }), state, summary };
      }
    }
    return {};
  }

  /* A SAP GUI debugger tool called by VERTEX itself, without a model: VERTEX Smart Debugger records through it. The
     answer is the server's, parsed, with the recorded block's summary (its replay file among it). */
  async function debuggerTool(name, tool, args) {
    if (!guiMode(name)) throw new Error("VERTEX: " + name + " is not a SAP GUI server.");
    const run = await ensure(name);
    if (!run.tools.some(t => t.name === tool)) throw new Error("MCP server " + name + " has no tool " + tool + ". Update it.");
    const result = await run.client.call(tool, args);
    const text = (result?.content || []).map(c => c.type === "text" ? c.text : JSON.stringify(c)).join("\n");
    if (result?.isError) throw new Error(text || tool + " failed.");
    const { state, summary } = await debuggerAnswer(run, tool, args, text);
    return { ...JSON.parse(text), ...(state ? { state } : {}), ...(summary ? { summary } : {}) };
  }

  async function runTool(name, tool, args) {
    const started = await ensure(String(name || ""));
    if (!started.tools.some(t => t.name === tool)) throw new Error("MCP server " + name + " has no tool " + tool + ".");
    return started.client.call(tool, args && typeof args === "object" ? args : {});
  }

  async function readVersion(reference) {
    if (typeof reference.uri !== "string" || !/^\/sap\/bc\/adt\/[\w/%.~-]+\/versions\/[\w.-]+\/[\w.-]+\/content$/.test(reference.uri)
      || decodeURIComponent(reference.uri).split("/").some(part => part === ".." || part === ".")) throw new Error("Invalid historical version URI.");
    const server = reference.toolset && ![VERTEX,ORCHESTRATOR].includes(reference.toolset) ? reference.toolset : "ARC-1";
    const run = await ensure(server);
    const tool = run.allTools.find(tool => tool.name === "SAPRead");
    if (!tool?.inputSchema?.properties?.type?.enum?.includes("VERSION_SOURCE")) throw new Error(server + " does not offer SAPRead VERSION_SOURCE.");
    const response = await run.client.call("SAPRead", { type: "VERSION_SOURCE", name: reference.name, versionUri: reference.uri });
    let source = (response?.content || []).filter(block => block.type === "text").map(block => block.text).join("\n");
    if (response?.isError) throw new Error(source || "Version read failed.");
    for (let layer = 0; layer < 4 && typeof source === "string"; layer++) { try { source = JSON.parse(source); } catch (_) { break; } }
    if (source && typeof source === "object") source = source.source;
    if (typeof source !== "string") throw new Error("The version tool returned no source text.");
    return source;
  }

  /* Toolsets: a few tools of another MCP server, offered to the model by one small enable_toolset tool and added
     only when it asks for them - so a question that needs none does not carry those servers' schemas. An
     enabled toolset stays for the rest of the session. */
  const toolsets = () => { const list = config().get("toolsets"); return (Array.isArray(list) ? list : []).filter(t => t && t.name && t.server && Array.isArray(t.tools)); };
  const enabled = new Map();       // toolset name -> { server, run, tools }
  const dropEnabled = name => { for (const [set, e] of enabled) if (e.server === name) enabled.delete(set); };
  const pattern = glob => new RegExp("^" + String(glob).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  // Jev orchestration does not expose toolset enabling; other modes keep always-marked sets.
  const offered = () => selected() === ORCHESTRATOR || guiMode(selected()) ? [] : toolsets().filter(t => t.always === true && t.server !== selected() && serverOn(t.server));
  async function enableToolset(name) {
    const set = offered().find(t => t.name === name);
    if (!set) throw new Error("No toolset " + name + ". Toolsets: " + (offered().map(t => t.name).join(", ") || "none") + ".");
    const entry = servers().find(s => s.name === set.server);
    if (!entry) throw new Error("Toolset " + name + " names MCP server " + set.server + ", which is not in vertex.chat.mcpServers.");
    const run = await ensure(set.server);
    const wanted = set.tools.map(pattern);
    // The whole set is kept, so a tool switched on again comes back; enabledTools() leaves out what is off.
    const all = run.allTools.filter(t => wanted.some(w => w.test(t.name))), tools = all.filter(t => toolOn(set.server, t.name));
    if (!tools.length) throw new Error("MCP server " + set.server + " offers none of the tools of toolset " + name + " (" + set.tools.join(", ") + ").");
    enabled.set(name, { server: set.server, run, tools: all });
    return { enabled: name, server: set.server, tools: tools.map(t => t.name),
      note: "API and Copilot executors receive these tools on the next step of this same request; Claude Code and Codex receive them from the next question" + (set.note ? ". " + set.note : ".") + (entry.note ? " " + entry.note : "") };
  }
  const enabledTools = () => [...enabled.values()].filter(e => e.server !== selected() && e.run.client.alive()).flatMap(e => e.tools.filter(tool => toolOn(e.server, tool.name)).map(tool => ({ tool, run: e.run })));

  /* VERTEX's own tool set wrapped: with an external server chosen, its tools replace VERTEX's SAP repository
     tools; the debugger (debug_*) and the ABAP transpiler stay VERTEX's. */
  function wrap(own) {
    // Kept beside any server: the debugger, the transpiler, and publishing a service binding, which no MCP server here does.
    const kept = tool => /^debug_/.test(tool.name) || /abap_transpiler/.test(tool.name) || tool.name === "publish_sap_service_binding";
    const current = () => { const run = runs.get(selected()); return run && run.client.alive() ? run : null; };
    const rowLimit = () => { const value = Number(config().get("queryMaxRows", 100)); return Number.isInteger(value) && value > 0 && value <= 10000 ? value : 100; };
    const rowField = tool => ["maxRows", "max_rows"].find(key => tool?.inputSchema?.properties?.[key]) || (tool?.name === "SAPQuery" ? "maxRows" : null);
    const defaultRows = tool => { const field = rowField(tool), property = tool?.inputSchema?.properties?.[field]; return Math.max(property?.minimum || 1, Math.min(property?.maximum || 10000, rowLimit())); };
    const queryArgs = (tool, args) => {
      if (tool?.name === "SAPRead" && !["TABLE_QUERY","TABLE_CONTENTS"].includes(args?.type)) return args;
      const field = rowField(tool); return field && args?.[field] == null ? { ...args, [field]: defaultRows(tool) } : args;
    };
    const asSchema = original => {
      // Where the code is read from is decided here, not by the model.
      if (original.name === "sap_run_report") {
        const { sources, ...properties } = original.inputSchema.properties;
        return { ...original, inputSchema: { ...original.inputSchema, properties } };
      }
      // ARC-1 sends software component LOCAL when none is given, and SAP refuses it for a Z or Y package (TR/462).
      const t = original.name === "SAPManage" && original.inputSchema?.properties?.softwareComponent
        ? { ...original, description: (original.description || "") + PACKAGE_RULE } : original;
      const field = rowField(t), schema = t.inputSchema || { type: "object", properties: {} };
      if (!field) return t;
      return { name: t.name, description: (t.description || "") + (field ? " Query results sent to the LLM contain at most " + rowLimit() + " rows. Report found, fetched and sent counts separately. Prefer narrow WHERE clauses, necessary columns and server-side aggregates." : ""),
        inputSchema: field && schema.properties?.[field] ? { ...schema, properties: { ...schema.properties, [field]: { ...schema.properties[field], default: defaultRows(t), description: "Rows to fetch; default " + defaultRows(t) + ". Prefer this limit or less. Larger fetches still send at most " + rowLimit() + " rows to the LLM; narrow the query instead when possible." } } } : schema,
        ...(t.annotations ? { annotations: t.annotations } : {}) };
    };
    /* A report recorded in SAP GUI: the chat reads its code through ADT when VERTEX has the system the GUI is logged on
       to, and only otherwise from the copy Smart Debugger takes along. A VERTEX system is found by its SAP system ID. */
    const ADT_READS = ["search_sap_objects", "read_sap_object", "read_sap_method", "run_sap_select"];
    const ownReads = () => guiMode(selected()) && adtSystems().length ? own.schemas.filter(tool => ADT_READS.includes(tool.name)) : [];
    const answerText = result => (result?.content || []).map(c => c.type === "text" ? c.text : JSON.stringify(c)).join("\n");
    async function runReport(run, args) {
      const listed = await run.client.call("sap_sessions", {});
      if (listed?.isError) throw new Error(answerText(listed));
      const ids = new Set(JSON.parse(answerText(listed)).sessions
        .filter(s => s.system && (args.connection === undefined || s.connection === args.connection)).map(s => s.system.toUpperCase()));
      const system = ids.size === 1 ? adtSystems().find(name => name.toUpperCase() === [...ids][0]) : undefined;
      const result = await run.client.call("sap_run_report", { ...args, sources: !system });
      if (result?.isError) throw new Error(answerText(result));
      const answer = JSON.parse(answerText(result));
      if (answer.status === "selection_screen") return JSON.stringify(answer);
      answer.source_code = system ? "Read it through ADT: read_sap_method, read_sap_object with system " + system + "."
        : "No VERTEX system is named " + ([...ids].join(", ") || "as this SAP system") + ", so ADT is not available. Read it with smd_source.";
      if (answer.file && importDebugRun) {
        try { answer.replay = await importDebugRun(answer.file, system); }
        catch (error) { answer.replay_error = error.message; }
      }
      return JSON.stringify(answer);
    }
    let conversation = null;
    const parentOf = async id => {
      if (!own.schemas.some(tool => tool.name === "run_sap_select")) return "";
      try {
        const found = await own.execute("run_sap_select", { sql: "SELECT trkorr, strkorr FROM e070 WHERE trkorr = '" + id + "'", max_rows: 1 });
        const parent = (typeof found === "string" ? JSON.parse(found) : found)?.rows?.[0]?.STRKORR;
        return isRequest(parent) ? parent : "";
      } catch (_) { return ""; }   // not readable: SAP decides
    };
    async function callExternal(run, name, given) {
      if (guiMode(run.name) && name === "sap_run_report") return runReport(run, given || {});
      const tool = run.tools.find(t => t.name === name);
      const chosen = guiMode(run.name) ? null : active();
      const { args, note } = await checkedArgs(tool, given, { system: chosen?.error ? "" : String(chosen?.system?.name || ""), parentOf, conversation });
      const result = await run.client.call(name, queryArgs(tool, args));
      const text = (result?.content || []).map(c => c.type === "text" ? c.text : JSON.stringify(c)).join("\n");
      if (result?.isError) throw new Error((text || name + " failed.") + (note ? "\n" + note : ""));
      if (guiMode(run.name)) {
        const { answer } = await debuggerAnswer(run, name, args, text, { orchestrator: selected() === ORCHESTRATOR });
        if (answer !== undefined) return answer;
      }
      const answer = llmQueryResult(text, rowLimit());
      return note && typeof answer === "string" ? answer + "\n" + note : answer;
    }
    const wrapped = Object.create(own);
    const orchestratorRuns = new Map();
    const guiQueues = new Map();
    const orchestratorRoute = name => orchestratorRuns.get(name);
    const serverScopes = [
      { name: "ARC-1", choice: "use_arc1_mcp", description: "Additional SAP ADT functions for transports, ATC, ABAP Unit, Git, service bindings and repository operations beyond VERTEX built-ins. Do not select for ordinary ABAP source reads, SQL SELECT or SAP GUI debugger recording." },
      { name: SAP_GUI, choice: "use_sap_debugger_mcp", description: "SAP GUI: discover windows, open transactions, inspect screens, grids and trees, fill fields, press keys and buttons, run and record ABAP reports, control a paused debugger and read recorded history." }
    ];
    const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const configuredScopes = () => serverScopes.filter(scope =>
      servers().some(server => server.name === scope.name) && serverOn(scope.name))
      .concat(otherGui().map(server => ({ name: server.name, choice: "use_" + slug(server.name) + "_mcp", otherGui: true,
        description: "Another SAP GUI server. " + (server.description || "") })));
    Object.defineProperty(wrapped, "orchestratorServers", {value: () => configuredScopes().map(scope => ({
      name: scope.choice, description: scope.description,
      inputSchema: { type: "object", properties: {} }
    }))});
    defineOrchestratorTools();
    function defineOrchestratorTools() {
      Object.defineProperty(wrapped, "orchestratorDebuggerTools", { value: () =>
        [...orchestratorRuns].filter(([, route]) => guiMode(route.run.name)).map(([name]) => name) });
      Object.defineProperty(wrapped, "orchestratorTools", {value:async (options = {}) => {
        orchestratorRuns.clear();
        const selectedServers = new Set(options.selectedServers || []);
        // Without the repository only the code a recorded run needs is read through ADT, as with the SAP GUI server itself.
        const sapGuiOnly = options.sapGuiOnly === true;
        const scopes = configuredScopes().filter(scope => selectedServers.has(scope.choice) && (!sapGuiOnly || guiMode(scope.name) || scope.otherGui));
        const ownTools = !sapGuiOnly ? own.schemas
          : scopes.some(scope => guiMode(scope.name)) && adtSystems().length ? own.schemas.filter(tool => ADT_READS.includes(tool.name)) : [];
        const names = new Set(ownTools.map(tool=>tool.name));
        const catalog = [...ownTools];
        for (const server of scopes) {
          if (options.signal?.aborted) throw options.signal.reason;
          const cold = !isRunning(server.name);
          if (cold) options.onStarting?.(startInfo(server.name));
          let run;
          try { run = await ensure(server.name); }
          catch (error) { options.onUnavailable?.({ name: server.name, error: error.message }); continue; }
          if (cold) options.onReady?.({ name: server.name, tools: run.tools.length });
          for (const tool of run.tools) {
            // Two SAP GUI servers may name a tool alike; the further one's then carries its server's name.
            const name = server.otherGui && names.has(tool.name) ? slug(server.name) + "_" + tool.name : tool.name;
            if (names.has(name)) throw new Error("Conflicting orchestrator tool name: " + name);
            names.add(name);
            orchestratorRuns.set(name, { run, tool: tool.name });
            catalog.push(run.name === "ARC-1" ? tool : server.otherGui ? { ...tool, name, description:
              "SAP GUI server " + server.name + ", with its own sessions and ids. " + (tool.description || "") } : { ...tool, description:
              "SAP GUI navigation, debugger and recording. Use sap_sessions to match connection/session to the intended window. " + (tool.description || "") });
          }
        }
        return catalog.map(asSchema);
      }});
    }
    const toolsetSchema = () => {
      const sets = offered();
      return sets.length ? [{ name: "enable_toolset", annotations: { readOnlyHint: true, destructiveHint: false },
        description: "Add extra SAP tools from another MCP server when the task needs them; API and Copilot executors can use them on the next step in this same request; Claude Code and Codex get them from the next question. They stay for the session. Call this tool yourself when needed, do not ask the user to invoke it. "
          + "Enable one only for what the other tools cannot do. Toolsets: " + sets.map(t => t.name + " (" + t.server + ")"
            + (selected() === ORCHESTRATOR ? "" : ": " + (t.description || t.tools.join(", ")))).join("; ") + "."
            + (selected() === ORCHESTRATOR ? " What each one does is in the MCP server catalog of the instructions." : ""),
        inputSchema: { type: "object", additionalProperties: false, required: ["toolset"],
          properties: { toolset: { type: "string", enum: sets.map(t => t.name) } } } }] : [];
    };
    Object.defineProperty(wrapped, "schemas", { get() {
      if (selected() === ORCHESTRATOR) return own.schemas.map(asSchema);
      const ext = current();
      if (guiMode(selected())) return (ext?.tools || []).concat(ext ? ownReads() : []).map(asSchema);
      const base = ext ? own.schemas.filter(kept).concat(ext.tools) : own.schemas;
      const names = new Set(base.map(t => t.name));
      const extra = enabledTools().map(e => e.tool).filter(t => !names.has(t.name) && names.add(t.name));
      return base.concat(toolsetSchema(), extra).map(asSchema);
    } });
    Object.defineProperty(wrapped, "instructions", { get() {
      const ext = current();
      const off = ext ? ext.allTools.filter(t => !toolOn(ext.name, t.name)).map(t => t.name) : [];
      const offNote = off.length ? "\n\nThe user switched off these tools of " + ext.name + "; do not plan with them: " + off.join(", ") + "." : "";
      if (guiMode(selected())) {
        return "Work in the user's open SAP GUI sessions. Call sap_sessions and verify which session the task refers to; the VERTEX system picker does not route these calls. "
          + "For any screen or transaction use sap_transaction, sap_screen, sap_fill and sap_press; read an ALV grid with sap_grid and open a row with sap_open_row. For a classic list, pass an id from list_items as sap_press.button. In SE24, choose the Execute Method icon on the same row as the method name. Field, button, tab, menu, list item and grid ids come from the last screen returned; do not guess them. Before saving, posting or deleting in SAP say what will change and ask, unless the user has already told you to do exactly that. "
          + "To run a report, to check what it does or to find a defect in it, use sap_run_report. It starts the report from SE38 in its own window, fills the selection screen and records the run to its end. Call it with screen_only first. Which runs the question needs is yours to decide from the request and the selection screen: when the user asks for all scenarios, variants or cases, run the report once for each of them yourself, one run after another, without asking in between. Ask only for values you cannot derive. The report really runs in SAP: before running one that changes data, say so and ask. After each run read its history with smd_history before you draw conclusions: follow a wrong value with variable, then compare the same place in the runs. A run marked incomplete or with values_truncated proves nothing about what is missing. Read the code where source_code of the answer says: through ADT when the system is available there, otherwise with smd_source. Line numbers of a class method's include (...CM001) count from its METHOD statement, as read_sap_method does. Cite recorded steps as [session <first 8 characters of run_id> step <n>]; the citation opens the recorded run. "
          + "To continue a program the user has already stopped in the ABAP debugger, call smd_discover first. If exactly one debugger matches the requested system and client, use its returned connection and session for smd_start, smd_state and smd_step. If several match, ask which one using their system, client and window title. If none match, report any skipped sessions and ask the user to pause in the ABAP Debugger. Prefer F8 when investigating a defect. Analyze the F8 stop summary, final values and recorded history before issuing further commands. If the trace is large or only partially displayed, use the stop summary and recording path. F5 advances the program and cannot reread that history. After a step timeout, do not retry the step or switch sessions. Use smd_discover once. If the prior debugger is absent and no sessions were skipped, report that it closed and that the final program outcome was not captured. Check the returned stop state before stepping again." + offNote;
      }
      return ext ? (own.instructions || "") + "\n\nSAP repository tools for this chat come from the MCP server " + ext.name
        + " (chosen in the VERTEX panel); VERTEX's own SAP read/write tools are not offered. The debugger and transpiler tools remain VERTEX's, and so does publish_sap_service_binding, which works on the system and client active in VERTEX."
        + (ext.note ? "\n\n" + ext.note : "")
        + (ext.instructions ? "\n\n" + ext.name + " says:\n" + ext.instructions : "") + offNote : own.instructions;
    } });
    // Defined, not assigned: VERTEX's own set may hold these as read-only properties, which assignment would refuse.
    const define = (key, value) => Object.defineProperty(wrapped, key, { value, enumerable: true });
    // For what VERTEX does itself, such as opening a clicked object: the picked server decides only what the model is offered.
    define("own", own);
    define("prepare", prepare);
    define("localGui", () => guiMode(selected()));
    /* The SAP GUI part of the picked server, for a request whose context leaves the SAP repository out: the GUI server
       or the orchestrator limited to it. Null when the picked server is neither. With explicit, the GUI server
       selected only because no SAP system is configured, or switched off, does not count. */
    define("guiView", ({ explicit = false } = {}) => {
      if (!withoutSap().servers.length) return null;
      const name = selected(), other = otherGui().some(server => server.name === name);
      if (name !== ORCHESTRATOR && !guiMode(name) && !other || explicit && (config().get("mcpServer", VERTEX) !== name || !serverOn(name))) return null;
      const view = Object.create(wrapped);
      const put = (key, value) => Object.defineProperty(view, key, { value, enumerable: true });
      if (name === ORCHESTRATOR) {
        Object.defineProperty(view, "schemas", { get: () => [], enumerable: true });
        put("orchestratorServers", () => wrapped.orchestratorServers().filter(choice =>
          configuredScopes().some(scope => scope.choice === choice.name && (guiMode(scope.name) || scope.otherGui))));
        put("orchestratorTools", options => wrapped.orchestratorTools({ ...options, sapGuiOnly: true }));
      } else if (other) {
        Object.defineProperty(view, "schemas", { get: () => (current()?.tools || []).map(asSchema), enumerable: true });
        Object.defineProperty(view, "instructions", { get: () => [current()?.note, current()?.instructions].filter(Boolean).join("\n\n"), enumerable: true });
        put("mcpNote", () => "SAP tools come from the MCP server " + name + ", which works in SAP GUI windows.\n");
      }
      return view;
    });
    // What the request says and what it answers, for the checks of a call that need the user's word.
    define("setConversation", value => { conversation = value; });
    define("orchestrator", () => selected() === ORCHESTRATOR);
    const fromToolset = name => enabledTools().find(e => e.tool.name === name);
    define("external", name => { if(selected() === ORCHESTRATOR) { const route = orchestratorRoute(name); return !!route?.run.tools.some(t=>t.name===route.tool); } const ext = current(); return !!ext?.tools.some(t => t.name === name) || (!guiMode(selected()) && !!fromToolset(name)); });
    define("mcpNote", () => { if (guiMode(selected())) return ""; const ext = current(); return (ext ? "SAP tools come from the MCP server " + ext.name
      + "; the VERTEX tool names mentioned elsewhere (read_sap_object, read_sap_method, ...) are not available - use " + ext.name + "'s tools instead.\n" : "")
      + (selected() === ORCHESTRATOR && guiChoices().length ? "Use " + SAP_GUI + " for SAP GUI screens and transactions, and for debugger discovery, recording and history. Verify the system, client and session before acting. Switch debugging on with the System menu entry that debugs ABAP: read its id with sap_screen and menus=true, and choose it with sap_press. Then send the Enter that opens ABAP Debugger once with sap_press, key 0. When the program stops in the debugger, that call answers with status stopped_in_debugger and debugger_session: do not repeat Enter, and use that session for smd_start and smd_step. If it reports instead that it did not finish, use smd_discover to find the debugger session. Use flow for a call graph or a stack-change recording. Pass the flow_args object returned by smd_start as the arguments to flow. For each subsequent block pass flow_args from the preceding flow summary. The session argument is the numeric session index. It returns up to 10,000 scanned steps per block, with only call stack changes saved. Use F8_STEPS for a line-by-line trace without values. Continue across block limits using the new revision, sum recorded positions and take the maximum stack depth across blocks. Use F8 with values for a separate targeted investigation. A sap_run_report run opens its own window.\n"
        : offered().length ? "More SAP tools can be added with enable_toolset when the task needs them: " + offered().map(t => t.name + " - " + (t.description || t.tools.join(", ")) + (t.note ? " " + t.note : "")).join("; ") + ".\n" : ""); });
    define("execute", async (name, args) => {
      if (selected() === ORCHESTRATOR) {
        if (name === "enable_toolset") throw new Error("Toolset enabling is unavailable in Jev orchestration.");
        if (own.schemas.some(tool=>tool.name===name)) return llmQueryResult(await own.execute(name,queryArgs(own.schemas.find(tool=>tool.name===name),args)),rowLimit());
        const { run, tool: toolName } = orchestratorRoute(name) || {};
        if (!run?.client.alive() || !run.tools.some(tool=>tool.name===toolName)) throw new Error("Tool is unavailable in VERTEX Orchestrator: " + name);
        if (!guiMode(run.name) && !servers().some(server => server.name === run.name && server.sapGui === true)) return callExternal(run, toolName, args);
        // SAP GUI calls run one after another: the server works through its requests in order.
        const previous = guiQueues.get(run.name) || Promise.resolve();
        const result = previous.then(() => callExternal(run, toolName, args));
        guiQueues.set(run.name, result.catch(() => {}));
        return result;
      }
      if (guiMode(selected())) {
        const run = current();
        if (run && ownReads().some(tool => tool.name === name)) return llmQueryResult(await own.execute(name, queryArgs(own.schemas.find(tool => tool.name === name), args)), rowLimit());
        if (!run?.tools.some(tool => tool.name === name)) throw new Error("Tool is unavailable in " + selected() + ": " + name);
        return callExternal(run, name, args);
      }
      if (name === "enable_toolset") return enableToolset(String(args && args.toolset || ""));
      const ext = current();
      const mine = !!(ext && ext.tools.some(t => t.name === name));
      const extra = !mine && fromToolset(name);
      if (!mine && !extra) return llmQueryResult(await own.execute(name, queryArgs(own.schemas.find(tool=>tool.name===name),args)),rowLimit());
      return callExternal(mine ? ext : extra.run, name, args);
    });
    return wrapped;
  }

  /* Newer npm versions of the servers' packages, checked when MCP Servers opens: server -> [{ name,
     installed, latest }] or { error }. Nothing is installed here; update() does it when the user asks. */
  let updates = {};
  async function checkUpdates() {
    const next = {};
    for (const entry of servers()) {
      const packages = packagesOf(entry);
      if (!packages.length) continue;
      try {
        next[entry.name] = [];
        for (const spec of packages) {
          const latest = await fetchLatest(spec.name);
          if (latest !== spec.version) next[entry.name].push({ name: spec.name, installed: spec.version, latest });
        }
      } catch (error) { next[entry.name] = { error: "Could not check for a newer version: " + error.message }; }
    }
    updates = next;
    return updates;
  }
  /* The user's Update: the newer versions go into vertex.chat.mcpVersions, the server starts on them, and the
     tool list it gives is kept with its version. A server that does not start is the error of this call. */
  async function update(name) {
    const found = updates[name];
    if (!servers().some(s => s.name === name) || !Array.isArray(found) || !found.length) throw new Error("No update is waiting for MCP server " + name + ".");
    await config().update("mcpVersions", { ...versions(), ...Object.fromEntries(found.map(u => [u.name, u.latest])) }, vscode.ConfigurationTarget.Global);
    await refresh(name);
    delete updates[name];
  }
  /* Starts server NAME once to read and keep its tool list; the chosen server is restarted instead. */
  async function refresh(name) {
    const old = runs.get(name);
    if (old) { old.client.stop(); runs.delete(name); dropEnabled(name); }
    await ensure(name);
  }
  /* Every server with what is kept of it: the info window's rows and the orchestrator's catalog. */
  function overview() {
    const kept = stored();
    return servers().map(entry => {
      const own = kept[entry.name];
      const sets = toolsets().filter(t => t.server === entry.name).map(t => ({ name: t.name, description: t.description || "", always: t.always === true,
        tools: own ? own.tools.filter(tool => t.tools.map(pattern).some(w => w.test(tool.name))).map(tool => tool.name) : [] }));
      const inSet = new Set(sets.flatMap(t => t.tools));
      return { name: entry.name, on: serverOn(entry.name), description: entry.description || "", version: own ? own.version : "", savedAt: own ? own.savedAt : "",
        packages: packagesOf(entry), update: updates[entry.name] || null, toolsets: sets,
        tools: own ? own.tools.map(tool => ({ ...tool, on: toolOn(entry.name, tool.name), toolsets: sets.filter(t => t.tools.includes(tool.name)).map(t => t.name) })) : null,
        outside: own ? own.tools.filter(tool => !inSet.has(tool.name)).length : 0 };
    });
  }
  /* The Settings search that shows what server NAME is configured by: SAP's adt.mcpServer settings for a server
     reached by URL from SAP's extension, the write settings a server's entry uses, the server list otherwise. */
  function settingsQuery(name) {
    if (name === VERTEX) return "vertex.chat";
    if (guiMode(name)) return "@id:vertex.chat.sapGuiMcpPath";
    const entry = servers().find(s => s.name === name);
    if (!entry) return "vertex.chat.mcpServers";
    if (entry.url && /\$\{adtMcp/.test(JSON.stringify(entry))) return "adt.mcpServer";
    if (/\$\{vsp/.test(JSON.stringify(entry))) return "vertex.chat.vsp";
    const option = WRITE_OPTIONS.find(o => o.uses.test(JSON.stringify(entry)));
    return option ? "vertex.chat." + option.setting : "vertex.chat.mcpServers";
  }

  /* The write settings server NAME depends on, each with its current value. */
  function writeOptions(name) {
    const entry = servers().find(s => s.name === name);
    if (!entry) return [];
    const text = JSON.stringify(entry);
    return WRITE_OPTIONS.filter(o => o.uses.test(text)).map(o => ({ setting: o.setting, label: o.label, choices: o.choices,
      value: accessValue(name, o.setting) }));
  }
  async function setWriteOption(setting, value) {
    const option = WRITE_OPTIONS.find(o => o.setting === setting);
    if (!option || !option.choices.some(c => c.value === value)) throw new Error("VERTEX: " + value + " is not a choice of vertex.chat." + setting + ".");
    // Answered for this system and client; the setting keeps the answer as the default for systems not yet answered.
    const key = accessKey(selected());
    if (key) {
      const all = { ...(accessStore.get() || {}) };
      all[key] = { ...(all[key] || {}), [setting]: value };
      await accessStore.update(all);
    }
    await config().update(setting, value, vscode.ConfigurationTarget.Global);
  }

  return { VERTEX, ORCHESTRATOR, choices, withoutSap, needsInstall, startInfo, checkUpdates, update, refresh, overview, servers, selected, prepare, runTool, readVersion, debuggerTool, wrap, stop, toolsets, settingsQuery, saveSwitches, writeOptions, setWriteOption, accessRemembered, isRunning,
    diagRouter, select: name => config().update("mcpServer", name, vscode.ConfigurationTarget.Global) };
}

module.exports = { checkedArgs, create, startClient, startHttpClient, VERTEX, ORCHESTRATOR, ACCESS, ABAP_ADT_ACCESS, fill, npmSpec, llmQueryResult };
