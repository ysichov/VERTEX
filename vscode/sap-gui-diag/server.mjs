/* The stdio MCP server of Smart Debugger over DIAG: SAP GUI for Windows without GUI scripting, through
   VERTEX's DIAG router (router-host.mjs). Its debugger tools have the names and arguments of sap-gui-mcp.exe
   and sap-gui-java/server.js, so VERTEX uses the three alike. Run with Node.js: node server.mjs.

   The debugger runs the script Z_SMART_DEBUGGER_DIAG in the Script Wrapper tool. A command goes to it as a
   request for SAP GUI that the router makes: the text in the wrapper's field COMMAND and its Start button
   (=_TOOL_WRP1_START). The answer comes back as a file: STATEFILE makes the script write its whole snapshot
   after every command, as Z_SMART_DEBUGGER_MCP sends it; SAP GUI writes the file. The wrapper's own table
   shows only the rows that fit on the screen, and DIAG carries only those, so it is not read. */
import { createInterface } from "node:readline";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { routerClient } from "./router-client.mjs";

const DEBUGGER = "RSTPDAMAIN";
const FIELD = "G_INPUT_PARAMETER-VALUE";
const FIELD_ID = "G_INPUT_PARAMETER-ID";
const START = "=_TOOL_WRP1_START";
const SCRIPT = "Z_SMART_DEBUGGER_DIAG";
/** smd_step actions the DIAG script runs, as its commands. */
const ACTIONS = ["F5", "F6", "F7", "F8", "F8_STEPS", "FAST", "RUN_TO"];
/** smd_path actions, as the script's commands PATH_RECORD, PATH_SEARCH and PATH_NEXT. */
const PATH_ACTIONS = ["record", "search", "next"];
/** Actions of the GUI scripting servers that the DIAG script has no command for. */
const NOT_HERE = ["SET_BREAKPOINT", "SMD_MCP_V1"];
/** Commands that record a block: their answer carries what VERTEX needs to append it to one replay. smd_path does too. */
const RECORDING = ["F8", "F8_STEPS", "FLOW"];
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STEP_MS = 300_000;
const STATE_MS = 30_000;

const schema = (properties, ...required) => ({ type: "object", additionalProperties: false, required, properties });
const CONNECTION = { type: "integer", minimum: 0, description: "Connection from smd_discover." };
const SESSION = { type: "integer", minimum: 0, description: "Session from smd_discover." };

const TOOLS = () => [
  { name: "smd_discover", description: "Find open ABAP Debugger sessions of SAP GUI connections through the VERTEX DIAG router, without starting a script or stepping. Use the returned connection and session for smd_start, smd_state and smd_step. script_loaded says whether " + SCRIPT + " runs in the debugger's Script Wrapper.",
    inputSchema: schema({}) },
  { name: "smd_start", description: "Attach to " + SCRIPT + " loaded in the Script Wrapper of a paused ABAP Debugger and read its state. Does not issue a step or continue. The script must be loaded by hand: Desktop, New Tool, Special Tools, Script Wrapper, Load.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION }, "connection", "session") },
  { name: "smd_state", description: "Read the Smart Debugger state of a debugger attached with smd_start: revision, status, reason and stack. Moves nothing.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION }, "connection", "session") },
  { name: "smd_step", description: "Advance " + SCRIPT + ". F5, F6, F7 step into, over, out. For several steps into, give F5 with steps (up to 1000): they run in SAP in one call, each recorded with its values, and the answer comes once, when they are done or something stopped them before (REASON step when all were taken). F8 records a block with values and stops at a breakpoint, the last statement of an event block, or the step limit. F8_STEPS records the same block line by line without values. FAST continues to the next breakpoint. RUN_TO resumes to program, include and line. revision is the one of the last state read. Check the returned STATUS, REASON, MESSAGE and STACK. REASON event_end is the last statement of an event block: the next step may end the program and close the debugger, so stop there and report unless the user asked to run on. SET_BREAKPOINT and the F8_STEPS trace target are not available over DIAG.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, revision: { type: "integer", minimum: 1 }, action: { type: "string", enum: ACTIONS },
      steps: { type: "integer", minimum: 1, maximum: 1000, description: "F5 only: the number of steps into." },
      program: { type: "string" }, include: { type: "string" }, line: { type: "integer", minimum: 1 } }, "connection", "session", "revision", "action") },
  { name: "flow", description: "Record one block of call stack changes in the debugger attached with smd_start: calls and returns, without values or line-by-line stops, for a call graph. Stops at a breakpoint, the last statement of an event block, after 10,000 executed steps, or at the end of the program. Read the returned revision and status before continuing.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, revision: { type: "integer", minimum: 1 } }, "connection", "session", "revision") },
  { name: "smd_profile", description: "Set the recording profile of " + SCRIPT + " for the rest of the session, or switch it off with profile null. The profile says what later steps record: record and skip (CP patterns of classes, programs, includes, function groups, function modules), skip_events (event blocks passed with all they call: include, line_from, line_to, name), depth (levels below the starting one, 0 is all), skip_rfc, and variables (program, routine, name: the only values read). Moves nothing.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, profile: { type: ["object", "null"], additionalProperties: false, properties: {
      record: { type: "array", items: { type: "string" } }, skip: { type: "array", items: { type: "string" } },
      skip_events: { type: "array", items: { type: "object", additionalProperties: false, required: ["include", "line_from", "line_to"],
        properties: { name: { type: "string" }, include: { type: "string" }, line_from: { type: "integer", minimum: 1 }, line_to: { type: "integer", minimum: 1 } } } },
      depth: { type: "integer", minimum: 0 }, skip_rfc: { type: "boolean" },
      variables: { type: "array", items: { type: "object", additionalProperties: false, required: ["name"],
        properties: { program: { type: "string" }, routine: { type: "string" }, name: { type: "string" } } } } } } }, "connection", "session", "profile") },
  { name: "smd_path", description: "Find the cause of a wrong value along its path. Needs a program run with the right result and one with the wrong one, each stopped in the block that calculates the value and attached with smd_start. record: in the right run, give path, the text (smd-path/1) that VERTEX Smart Debugger copies with Copy path for Smart Debugger; the program runs to the last statement of the path in this block and the answer has path_file, kept until the next record in that session. search: in the wrong run, give that path_file; Smart Debugger compares every call of the path, goes into the one whose result differs and stops behind the statement that makes the difference. next: the difference it stopped at is as it should be (for example another order number); it goes on to the next one. Every stop is recorded with its values. search and next change variables back and run calls a second time, so what a call writes to the database or sends happens twice: use them only after the user agreed to that. PATH.REASONING of the answer explains, step by step, what was compared and what follows; REASON is path_found (at a difference; decide with the user whether it is the cause or expected), path_parted (the runs took different ways), path_nothing, path_recorded, path_limit or path_error.",
    inputSchema: schema({ connection: CONNECTION, session: SESSION, revision: { type: "integer", minimum: 1 }, action: { type: "string", enum: PATH_ACTIONS },
      path: { type: "string", description: "record only: the smd-path/1 text." },
      path_file: { type: "string", description: "search only: path_file of the record answer." } }, "connection", "session", "revision", "action") },
];

const ARGUMENTS = {
  smd_discover: [], smd_start: ["connection", "session"], smd_state: ["connection", "session"],
  smd_step: ["connection", "session", "revision", "action", "steps", "program", "include", "line"],
  flow: ["connection", "session", "revision"], smd_profile: ["connection", "session", "profile"],
  smd_path: ["connection", "session", "revision", "action", "path", "path_file"],
};

const invalid = (message) => Object.assign(new Error(message), { invalid: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createServer({ router = routerClient(), write = (line) => process.stdout.write(line + "\n"), stateDir = join(tmpdir(), "vertex-diag") } = {}) {
  /** The state file of a session: SAP GUI writes it, this server reads it. */
  const stateFile = (connection, session) => join(stateDir, `state-${connection}-${session}.json`);
  /** The profile file of a session: this server writes it, the script reads it through SAP GUI. */
  const profileFile = (connection, session) => join(stateDir, `profile-${connection}-${session}.json`);
  /** The path of a session: this server writes it, the script adds the values of the right run. */
  const pathFile = (connection, session) => join(stateDir, `path-${connection}-${session}.txt`);
  const sessionId = (connection, session) => `diag/${connection}/${session}`;
  /** Sessions attached with smd_start. */
  const attached = new Set();

  function readState(file) {
    try {
      const at = statSync(file).mtimeMs;
      return { at, state: JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) };
    } catch { return undefined; }
  }

  async function debuggerSession(connection, session) {
    const s = (await router.sessions()).find((x) => x.connection === connection && x.session === session);
    if (!s) throw new Error(`No session ${session} on connection ${connection} through the VERTEX DIAG router. Call smd_discover.`);
    if (s.program !== DEBUGGER) throw new Error(`Session ${session} on connection ${connection} shows ${s.title || s.program}, not the ABAP Debugger.`);
    if (s.popup) throw new Error(`A popup is open in the debugger: ${s.popup.title}. Close it in SAP GUI first.`);
    if (s.fields[FIELD_ID] !== "COMMAND" || !Object.hasOwn(s.fields, FIELD)) throw new Error(`${SCRIPT} is not loaded in the debugger's Script Wrapper. Load it by hand: Desktop, New Tool, Special Tools, Script Wrapper, Load.`);
    return s;
  }

  /** Fails at once when, after the command, SAP showed a screen in another session of the connection or in this one
      a screen not the debugger's, while the debugger has not answered: the program ended, or it waits on its own
      screen, and the script cannot write a state before that changes. */
  async function leftDebugger(connection, session, sentAt, text) {
    const all = (await router.sessions()).filter((x) => x.connection === connection);
    const own = all.find((x) => x.session === session);
    const command = text.split(" ")[0];
    if (own && own.shown_at > sentAt && own.program !== DEBUGGER)
      throw new Error(`After ${command} session ${session} shows ${own.title || own.program} ${own.dynpro}, not the debugger: the program ended and closed the debugger. Do not repeat the command.`);
    if (own && !own.waiting) return;
    const other = all.find((x) => x.session !== session && x.shown_at > sentAt);
    if (other)
      throw new Error(`After ${command} the debugger has not answered and session ${other.session} shows ${other.title || other.program} ${other.dynpro}: the program ended, or it waits on that screen. Do not repeat the command; look at SAP GUI.`);
  }

  /** Sends one command and waits for the state file of a newer revision than before. */
  async function command(connection, session, text, waitMs) {
    const file = stateFile(connection, session);
    const before = readState(file);
    const sentAt = Date.now();
    await router.send(connection, session, START, FIELD, text);
    const until = sentAt + waitMs;
    let checkedAt = sentAt;
    while (Date.now() < until) {
      await sleep(300);
      const now = readState(file);
      if (now && now.at >= sentAt - 1000 && !(before && Number(now.state.REVISION) <= Number(before.state.REVISION) && now.at === before.at)) return now.state;
      if (Date.now() - checkedAt >= 1000) {
        checkedAt = Date.now();
        await leftDebugger(connection, session, sentAt, text);
      }
    }
    throw new Error(`No state from ${SCRIPT} within ${waitMs / 1000} s after ${text.split(" ")[0]}. The program may still run, or it ended and closed the debugger. Call smd_discover once; do not repeat the command.`);
  }

  async function call(name, args) {
    if (!Object.hasOwn(ARGUMENTS, name)) throw invalid("Unknown tool");
    for (const key of Object.keys(args)) if (!ARGUMENTS[name].includes(key)) throw invalid("Unknown argument " + key);
    if (name === "smd_discover") {
      const all = await router.sessions();
      const found = all.filter((s) => s.program === DEBUGGER).map((s) => ({ id: sessionId(s.connection, s.session), connection: s.connection, session: s.session, system: s.system, client: s.client, user: s.user, title: s.title,
        script_loaded: s.fields[FIELD_ID] === "COMMAND", attached: attached.has(`${s.connection}:${s.session}`), ...(s.popup ? { popup: s.popup.title } : {}) }));
      return { debuggers: found, sessions_read: all.length, router_port: router.port };
    }
    for (const key of ["connection", "session"]) if (!Number.isInteger(args[key]) || args[key] < 0) throw invalid("Expected connection and session");
    const { connection, session } = args;
    const key = `${connection}:${session}`;
    if (name === "flow" && !Number.isInteger(args.revision)) throw invalid("Expected revision");
    if (name === "smd_profile" && (args.profile === undefined || Array.isArray(args.profile) || typeof args.profile !== "object")) throw invalid("Expected profile, an object or null");
    if (name === "smd_step") {
      if (NOT_HERE.includes(args.action)) throw new Error(`${args.action} is not available over DIAG: ${SCRIPT} has no command for it.`);
      if (!ACTIONS.includes(args.action)) throw invalid("Invalid step");
      if (!Number.isInteger(args.revision)) throw invalid("Expected revision");
      if (args.action === "RUN_TO" && !(args.program && args.include && Number.isInteger(args.line))) throw invalid("RUN_TO requires program, include and line");
      if (args.action !== "RUN_TO" && (args.program || args.include || args.line)) throw invalid("program, include and line belong to RUN_TO");
      if (args.steps !== undefined && (args.action !== "F5" || !Number.isInteger(args.steps) || args.steps < 1 || args.steps > 1000)) throw invalid("steps is a number from 1 to 1000 and belongs to F5");
    }
    if (name === "smd_path") {
      if (!PATH_ACTIONS.includes(args.action)) throw invalid("Invalid path action");
      if (!Number.isInteger(args.revision)) throw invalid("Expected revision");
      if ((args.action === "record") !== (typeof args.path === "string")) throw invalid("path belongs to record, which requires it");
      if ((args.action === "search") !== (typeof args.path_file === "string")) throw invalid("path_file belongs to search, which requires it");
      // The script opens the file by this name: only files this server made.
      if (args.path_file !== undefined && (dirname(resolve(args.path_file)) !== resolve(stateDir) || !/^path-\d+-\d+\.txt$/.test(args.path_file.split(/[\\/]/).pop())))
        throw invalid("path_file is the one of a record answer");
    }
    const s = await debuggerSession(connection, session);
    // The answer as the SAP GUI server gives it: VERTEX keeps a recording of it by session.
    const block = (state) => ({ session: sessionId(connection, session), system: s.system, client: s.client, state });
    // As the GUI scripting servers answer a recorded block: the script's recording ID keeps the blocks of a run in
    // one replay, and the stack before the block is where it starts.
    const recorded = (state, initial) => ({ ...block(state),
      recording_id: GUID.test(String(state.RECORDING_ID || "")) ? String(state.RECORDING_ID).toLowerCase() : null,
      program: Object.hasOwn(state, "RECORDING_PROGRAM") ? state.RECORDING_PROGRAM : null, initial_stack: initial.STACK,
      initial_state: { STACK: initial.STACK, SOURCE: initial.SOURCE, SOURCE_START: initial.SOURCE_START } });
    if (name === "smd_start") {
      mkdirSync(stateDir, { recursive: true });
      const state = await command(connection, session, `STATEFILE ${stateFile(connection, session)}`, STATE_MS);
      attached.add(key);
      return block(state);
    }
    if (!attached.has(key)) throw new Error("Call smd_start for this session first.");
    if (name === "smd_state") return block(await command(connection, session, "STATE", STATE_MS));
    if (name === "smd_profile") {
      if (args.profile === null) return block(await command(connection, session, "PROFILE OFF", STATE_MS));
      mkdirSync(stateDir, { recursive: true });
      writeFileSync(profileFile(connection, session), JSON.stringify(args.profile), "utf8");
      return block(await command(connection, session, `PROFILE ${profileFile(connection, session)}`, STATE_MS));
    }
    const last = readState(stateFile(connection, session));
    if (!last || Number(last.state.REVISION) !== args.revision) throw new Error(`Stale revision ${args.revision}: the last state is revision ${last ? last.state.REVISION : "unknown"}. Read smd_state again.`);
    if (name === "smd_path") {
      if (args.action === "next") return recorded(await command(connection, session, "PATH_NEXT", STEP_MS), last.state);
      if (args.action === "search") return recorded(await command(connection, session, `PATH_SEARCH ${resolve(args.path_file)}`, STEP_MS), last.state);
      // One name for a session: SAP GUI asks the user about each file name it has not read before.
      const file = pathFile(connection, session);
      writeFileSync(file, args.path, "utf8");
      const state = await command(connection, session, `PATH_RECORD ${file}`, STEP_MS);
      return { ...recorded(state, last.state), ...(state.REASON === "path_recorded" ? { path_file: file } : {}) };
    }
    const action = name === "flow" ? "FLOW" : args.action;
    const text = action === "RUN_TO" ? `RUN_TO ${args.program} ${args.include} ${args.line}`
      : args.steps !== undefined ? `F5 ${args.steps}` : action;
    const state = await command(connection, session, text, STEP_MS);
    if (!RECORDING.includes(action)) return block(state);
    if (action === "FLOW") state.FLOW_BASE = last.state.STACK;
    return recorded(state, last.state);
  }

  async function handle(request) {
    const { method, params = {} } = request;
    if (method === "initialize") {
      const asked = params.protocolVersion;
      return { protocolVersion: ["2024-11-05", "2025-03-26", "2025-06-18"].includes(asked) ? asked : "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: "sap-gui-diag", version: "0.1.0" } };
    }
    if (method === "ping") return {};
    if (method === "tools/list") return { tools: TOOLS() };
    if (method === "tools/call") {
      try {
        const answer = await call(params.name, params.arguments || {});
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
    try { request = JSON.parse(text); } catch { return write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })); }
    if (!request || request.jsonrpc !== "2.0" || typeof request.method !== "string") return write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }));
    if (request.id === undefined) return;
    try {
      const result = await handle(request);
      write(JSON.stringify(result === undefined ? { jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Method not found" } } : { jsonrpc: "2.0", id: request.id, result }));
    } catch (error) {
      write(JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32602, message: "Invalid parameters: " + error.message } }));
    }
  }

  return { line, handle, call };
}

export { TOOLS };

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const router = routerClient();
  // The router starts with the server, not at the first tool call: SAP GUI logs on through it before any.
  router.status().catch((e) => process.stderr.write(e.message + "\n"));
  const server = createServer({ router });
  const input = createInterface({ input: process.stdin });
  // VERTEX sends SAP GUI calls one after another; a second one meanwhile waits for the router as any other.
  input.on("line", (text) => { server.line(text); });
  input.on("close", () => process.exit(0));
}
