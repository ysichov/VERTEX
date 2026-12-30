"use strict";
/* The stdio MCP server of GUI<->ABAP Script on macOS: SAP GUI for Java through the VERTEX bridge. Its tools,
   arguments and answers are those of sap-gui-mcp.exe on Windows, so VERTEX and any other MCP client use the
   two alike. Run with Node.js: node server.js. */
const readline = require("readline");
const { connect } = require("./bridge-client");
const { screens, index, scriptName } = require("./gui");
const { reports, history, source } = require("./report");

const schema = (properties, ...required) => ({ type: "object", additionalProperties: false, required, properties });
const prop = (type, description) => ({ type, description });
const CONNECTION = { type: "integer", minimum: 0, description: "SAP GUI connection from sap_sessions." };
const SESSION = { type: "integer", minimum: 0, description: "Window number from sap_sessions." };
const ACTIONS = ["F5", "F6", "F7", "F8", "F8_STEPS", "FAST", "RUN_TO", "SET_BREAKPOINT", "SMD_MCP_V1"];

const TOOLS = () => [
  { name: "sap_run_report", description: "Run an ABAP report in SAP GUI and record its whole execution with Smart Debugger, like a transpiler run but in SAP. Opens the report from SE38 in a window of its own. Call with screen_only first to see the selection fields, then once per scenario with selection. Every call starts from the report's default selection. Returns run_id, the output list and the number of recorded steps; read them with smd_history. The report really runs, with all its side effects.",
    inputSchema: schema({ program: prop("string", "Exact name of the report."), connection: CONNECTION,
      screen_only: prop("boolean", "Return the selection screen fields without running the report."),
      selection: { type: "object", additionalProperties: true, description: "Field name to value, as screen_only names them. Choose a radio button or tick a box with \"X\". A range is NAME-LOW and NAME-HIGH. Fields left out keep their defaults." },
      breakpoints: { type: "array", items: { type: "integer", minimum: 1 }, description: "Lines of the report's own source where recording may start. They are set in SE38 and removed after the run. Without them recording starts at the first statement." },
      sources: prop("boolean", "true also records the source of every include the run went through. Use it only when the system cannot be read through ADT. Read it with smd_source.") }, "program") },
  { name: "smd_history", description: "Read the recorded steps of a sap_run_report run: the path through the code and every changed value with the line that changed it. Filter by variable to follow one value, or by object and line to see each time a line was reached.",
    inputSchema: schema({ run_id: prop("string", "run_id of sap_run_report or its first 8 characters."), from_step: { type: "integer", minimum: 1 },
      limit: { type: "integer", minimum: 1, maximum: 1000, description: "Steps to return, 200 by default." },
      variable: prop("string", "Only steps where this variable or its fields changed, such as LS_RESULT-AMOUNT."),
      object: prop("string", "Only steps in this program, class, include or routine."), line: { type: "integer", minimum: 1 } }, "run_id") },
  { name: "smd_source", description: "Read the source of an include recorded by sap_run_report with sources. For a system that can be read through ADT, read the source there.",
    inputSchema: schema({ run_id: prop("string", "run_id of sap_run_report or its first 8 characters."), include: prop("string", "Include name as smd_history shows it."),
      from_line: { type: "integer", minimum: 1 }, to_line: { type: "integer", minimum: 1 } }, "run_id", "include") },
  { name: "sap_sessions", description: "List the open SAP GUI windows with system, client, user and transaction.", inputSchema: schema({}) },
  { name: "sap_screen", description: "Read the current screen of a SAP GUI window: fields, buttons, tabs, trees, message, list or grid text. list_items are the texts and icons of a classic list on screen, for sap_press.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, menus: prop("boolean", "true also lists the menu entries.") }, "connection", "session") },
  { name: "sap_grid", description: "Read rows of an ALV grid on the current screen, all columns or the named ones.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, grid: prop("string", "Grid id from sap_screen."),
      columns: { type: "array", items: { type: "string" }, description: "Technical column names from sap_screen." },
      from_row: { type: "integer", minimum: 1 }, limit: { type: "integer", minimum: 1, maximum: 500, description: "Rows to return, 100 by default." } }, "connection", "session", "grid") },
  { name: "sap_open_row", description: "Double-click a row of an ALV grid and return the next screen.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, grid: prop("string", "Grid id from sap_screen."), row: { type: "integer", minimum: 1 },
      column: prop("string", "Column to double-click; the first one by default.") }, "connection", "session", "grid", "row") },
  { name: "sap_tree", description: "Read the nodes of a tree on the current screen in the order shown. Without node: the nodes loaded so far. With node: the nodes below it; a collapsed folder is expanded first.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, tree: prop("string", "Tree id from sap_screen."), node: prop("string", "Key of a node from sap_tree."),
      from_row: { type: "integer", minimum: 1 }, limit: { type: "integer", minimum: 1, maximum: 500, description: "Nodes to return, 100 by default." } }, "connection", "session", "tree") },
  { name: "sap_open_node", description: "Double-click a node of a tree and return the next screen.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, tree: prop("string", "Tree id from sap_screen."), node: prop("string", "Key of a node from sap_tree.") }, "connection", "session", "tree", "node") },
  { name: "sap_fill", description: "Fill fields of the current screen by name and return the screen. Saves nothing.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, values: { type: "object", additionalProperties: true, description: "Field name to value, or field id to value where sap_screen shows an id. Choose a radio button or tick a box with \"X\"; a list takes the key of an option." } }, "connection", "session", "values") },
  { name: "sap_press", description: "Press a key or a button of the current screen, open a tab, choose a menu entry or double-click an item of a classic list, and return the next screen.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, key: { type: "integer", enum: [0, 3, 8, 12], description: "0 Enter, 3 Back, 8 Execute, 12 Cancel." },
      button: prop("string", "Id of a button, tab, menu entry or list item from sap_screen. The id of an Inputfield submits what sap_fill entered there.") }, "connection", "session") },
  { name: "sap_transaction", description: "Start a transaction in a SAP GUI window, leaving what is open there. Unsaved input in that window is lost.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, code: prop("string", "Transaction code.") }, "connection", "session", "code") },
  { name: "smd_discover", description: "Find open ABAP Debugger sessions without starting a script or stepping. Use the returned connection and session for smd_start, smd_state and smd_step.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} } },
  { name: "smd_state", description: "Read Smart Debugger stack in SAP GUI. Zero-based connection and session.",
    inputSchema: { type: "object", additionalProperties: false, properties: { connection: { type: "integer", minimum: 0, default: 0 }, session: { type: "integer", minimum: 0, default: 1 } } } },
  { name: "flow", description: "Record one block of call stack changes in a paused ABAP debugger. Records calls and returns without variable values or line-by-line stops. Use this to build a call graph. Stops at a breakpoint, after 10,000 executed steps, or at program end. Read the returned revision and status before continuing.",
    inputSchema: { type: "object", additionalProperties: false, required: ["connection", "session", "revision"],
      properties: { connection: { type: "integer", minimum: 0 }, session: { type: "integer", minimum: 0 }, revision: { type: "integer", minimum: 1 } } } },
  { name: "smd_step", description: "Advance " + scriptName() + ". F8_STEPS records positions and stack depth without reading values; use it for the initial analytical pass. Supply program, include and line together to stop and save on that line before executing it; repeat the target across blocks. Set stop_on_z_exit to true to save at the first return to SAP standard code with no application frame left. F8 records a block with values. Both save the block and stop at limit or breakpoint; F8 can also stop at the value volume limit. FAST continues. RUN_TO resumes to a target. SET_BREAKPOINT sets a source breakpoint without resuming. Both require program, include and line. SMD_MCP_V1 refreshes. Check returned STATUS and actual STACK.",
    inputSchema: { type: "object", additionalProperties: false, required: ["connection", "session", "revision", "action"],
      properties: { connection: { type: "integer", minimum: 0 }, session: { type: "integer", minimum: 0 }, revision: { type: "integer", minimum: 1 }, action: { type: "string", enum: ACTIONS },
        program: { type: "string" }, include: { type: "string" }, line: { type: "integer", minimum: 1 },
        stop_on_z_exit: { type: "boolean", description: "F8_STEPS only. Stop after leaving the last application frame." },
        include_sources: { type: "boolean", description: "F8_STEPS only. Include source from SAP Debugger when ADT is unavailable." } } } },
  { name: "smd_start", description: "Load and start the installed " + scriptName() + " in a paused SAP ABAP Debugger, or read its existing panel. Does not issue a step or continue.",
    inputSchema: { type: "object", additionalProperties: false, required: ["connection", "session"], properties: { connection: { type: "integer", minimum: 0 }, session: { type: "integer", minimum: 0 } } } },
  { name: "smd_profile", description: "Set the recording profile of " + scriptName() + " for the rest of the session, or switch it off with profile null. The profile says what later steps record: record and skip (masks of programs, classes and routines), skip_events, depth, skip_rfc, table_rows and variables. Attach with smd_start first. Moves nothing; the answer has a new revision and the active profile in PROFILE.",
    inputSchema: { type: "object", additionalProperties: false, required: ["connection", "session", "profile"],
      properties: { connection: { type: "integer", minimum: 0 }, session: { type: "integer", minimum: 0 }, profile: { type: ["object", "null"], additionalProperties: true } } } }
];

const ARGUMENTS = {
  sap_run_report: ["program", "connection", "screen_only", "selection", "breakpoints", "sources"],
  smd_history: ["run_id", "from_step", "limit", "variable", "object", "line"], smd_source: ["run_id", "include", "from_line", "to_line"],
  sap_sessions: [], sap_screen: ["connection", "session", "menus"], sap_grid: ["connection", "session", "grid", "columns", "from_row", "limit"],
  sap_open_row: ["connection", "session", "grid", "row", "column"], sap_tree: ["connection", "session", "tree", "node", "from_row", "limit"],
  sap_open_node: ["connection", "session", "tree", "node"], sap_fill: ["connection", "session", "values"], sap_press: ["connection", "session", "key", "button"],
  sap_transaction: ["connection", "session", "code"], smd_discover: [], smd_state: ["connection", "session"], flow: ["connection", "session", "revision"],
  smd_start: ["connection", "session"], smd_profile: ["connection", "session", "profile"], smd_step: null
};

function stepArguments(args) {
  const action = args.action;
  if (!ACTIONS.includes(action)) throw new Error("Invalid step");
  for (const key of ["connection", "session"]) if (!Object.hasOwn(args, key)) throw new Error("Expected connection and session");
  const allowed = ["connection", "session", "action", "revision"];
  if (action === "F8_STEPS") allowed.push("stop_on_z_exit", "include_sources");
  if (["RUN_TO", "F8_STEPS", "SET_BREAKPOINT"].includes(action)) allowed.push("program", "include", "line");
  for (const key of Object.keys(args)) if (!allowed.includes(key)) throw new Error("Unknown argument");
  return action;
}

/* One server: the bridge is opened at the first SAP GUI call, so tools/list answers without SAP GUI. */
function createServer({ connectGui = connect, write = line => process.stdout.write(line + "\n") } = {}) {
  let ready = null;
  const parts = () => ready ||= (async () => {
    const shared = screens(await connectGui());
    return { shared, runs: reports(shared) };
  })().catch(error => { ready = null; throw error; });

  async function call(name, args, meta) {
    if (!Object.hasOwn(ARGUMENTS, name)) throw Object.assign(new Error("Unknown tool"), { invalid: true });
    if (name !== "smd_step") for (const key of Object.keys(args)) if (!ARGUMENTS[name].includes(key)) throw Object.assign(new Error("Unknown argument"), { invalid: true });
    if (name === "smd_history") return history(args);
    if (name === "smd_source") return source(args);
    // The debugger tools' arguments are checked before SAP GUI is reached.
    const flow = name === "flow", step = name === "smd_step", start = name === "smd_start", profile = name === "smd_profile";
    let action = null;
    try {
      if ((start || flow || profile) && !(Object.hasOwn(args, "connection") && Object.hasOwn(args, "session"))) throw new Error("Expected connection and session");
      if (flow && !Object.hasOwn(args, "revision")) throw new Error("Expected connection, session and revision");
      if (profile && (args.profile === undefined || Array.isArray(args.profile) || typeof args.profile !== "object")) throw new Error("Expected profile, an object or null");
      action = flow ? "FLOW" : profile ? "PROFILE" : step ? stepArguments(args) : null;
      if (flow || step || start || profile || name === "smd_state") index(args, "connection", 0);
    } catch (error) { throw Object.assign(error, { invalid: true }); }
    const { shared, runs } = await parts();
    if (name === "sap_run_report") {
      const token = meta && meta.progressToken;
      let count = 0;
      const progress = ["string", "number"].includes(typeof token)
        ? message => write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/progress", params: { progressToken: token, progress: ++count, message } })) : null;
      return runs.runReport(args, progress);
    }
    if (name === "sap_sessions") return shared.sessions();
    if (name === "smd_discover") return shared.discover().catch(error => { throw new Error("Could not discover SAP GUI debuggers. " + error.message); });
    if (name.startsWith("sap_")) return shared.screenTool(name, args);
    try { return await shared.snapshot(args, action, start); }
    catch (error) { throw new Error("Check SAP GUI, scripting and session index. " + error.message); }
  }

  async function handle(request) {
    const { id, method, params = {} } = request;
    if (method === "initialize") {
      const asked = params.protocolVersion;
      return { protocolVersion: ["2024-11-05", "2025-03-26", "2025-06-18"].includes(asked) ? asked : "2025-11-25", capabilities: { tools: {} },
        serverInfo: { name: "sap-gui-java", version: "0.1.0" } };
    }
    if (method === "ping") return {};
    if (method === "tools/list") return { tools: TOOLS() };
    if (method === "tools/call") {
      try {
        const answer = await call(params.name, params.arguments || {}, params._meta);
        return { isError: false, content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }] };
      } catch (error) {
        if (error.invalid) throw error;
        return { isError: true, content: [{ type: "text", text: error.message }] };
      }
    }
    return undefined;
  }

  async function line(text) {
    let request;
    try { request = JSON.parse(text); } catch (_) { return write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })); }
    if (!request || request.jsonrpc !== "2.0" || typeof request.method !== "string") return write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }));
    if (request.id === undefined) return;
    try {
      const result = await handle(request);
      write(JSON.stringify(result === undefined ? { jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Method not found" } } : { jsonrpc: "2.0", id: request.id, result }));
    } catch (error) {
      write(JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32602, message: "Invalid parameters: " + error.message } }));
    }
  }

  async function close() {
    if (!ready) return;
    try { await (await ready).runs.closeOwnWindows(); } catch (_) { }
  }
  return { line, handle, close, call };
}

if (require.main === module) {
  const server = createServer();
  const input = readline.createInterface({ input: process.stdin });
  // Requests run side by side as on Windows; VERTEX itself sends SAP GUI calls one after another.
  input.on("line", text => { server.line(text); });
  // The client has gone: windows this server opened for its runs are closed, as sap-gui-mcp.exe does.
  const leave = () => { Promise.race([server.close(), new Promise(resolve => setTimeout(resolve, 5000))]).finally(() => process.exit(0)); };
  input.on("close", leave);
  process.on("SIGTERM", leave);
}

module.exports = { createServer, TOOLS };
