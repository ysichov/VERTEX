"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const load = () => import("../sap-gui-diag/server.mjs");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-sap-gui-diag-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

/* The router and the script in miniature: a send writes the state file as Z_SMART_DEBUGGER_DIAG does. */
function fakeRouter({ fields = { "G_INPUT_PARAMETER-ID": "COMMAND", "G_INPUT_PARAMETER-VALUE": "" }, program = "RSTPDAMAIN", line = 20, write = true, endsOn = "" } = {}) {
  const sent = [];
  let revision = 1, file = null, at = line, waiting = false, mainAt = 0, profile = "";
  return {
    sent, port: 3296,
    sessions: async () => [
      { connection: 0, session: 0, program: "SAPLSMTR_NAVIGATION", title: "SAP Easy Access", fields: {}, waiting: false, shown_at: mainAt },
      { connection: 0, session: 1, program, title: "ABAP Debugger(1)", system: "ALC", client: "100", user: "U", fields, waiting, shown_at: 0 }],
    send: async (connection, session, okcode, field, text) => {
      sent.push({ connection, session, okcode, field, text });
      const [action, ...rest] = text.split(" ");
      // The program ends: the debugger never answers, and SAP shows the program's own screen in session 0.
      if (action === endsOn) { waiting = true; mainAt = Date.now() + 1; return { ok: true, sent: 300 }; }
      if (action === "STATEFILE") file = rest.join(" ");
      if (action === "F5") at = 30;
      revision++;
      if (action === "F8" || action === "F8_STEPS" || action === "FLOW") at += 10;
      if (action === "PROFILE") profile = rest[0] === "OFF" ? "" : fs.readFileSync(rest.join(" "), "utf8");
      if (write && file) fs.writeFileSync(file, JSON.stringify({ PROTOCOL: "smd-mcp/1", REVISION: revision, STATUS: "stopped", REASON: action === "F5" ? "step" : { PATH_RECORD: "path_recorded", PATH_SEARCH: "path_found", PATH_NEXT: "path_nothing" }[action] || "",
        STACK: [{ PROGRAM: "ZLAB", LINE: at }], RECORDING_ID: "8A7B6C5D-1234-4567-8901-ABCDEFABCDEF", RECORDING_PROGRAM: "ZLAB", PROFILE: profile }));
      return { ok: true, sent: 300 };
    }
  };
}

const text = r => r.content[0].text;

test("tools: the debugger tools of the GUI scripting servers, with the DIAG actions", async () => {
  const { TOOLS } = await load();
  const names = TOOLS().map(t => t.name);
  assert.deepEqual(names, ["smd_discover", "smd_start", "smd_state", "smd_step", "flow", "smd_profile", "smd_path"]);
  assert.deepEqual(TOOLS().find(t => t.name === "smd_step").inputSchema.properties.action.enum, ["F5", "F6", "F7", "F8", "F8_STEPS", "FAST", "RUN_TO"]);
});

test("discover lists debugger sessions only, and whether the script is loaded", async () => {
  const { createServer } = await load();
  const server = createServer({ router: fakeRouter(), stateDir: path.join(dir, "d1") });
  const answer = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "smd_discover", arguments: {} } })));
  assert.equal(answer.debuggers.length, 1);
  assert.equal(answer.debuggers[0].session, 1);
  assert.equal(answer.debuggers[0].id, "diag/0/1");
  assert.equal(answer.debuggers[0].script_loaded, true);
});

test("start switches the state file on and steps send the command through Start", async () => {
  const { createServer } = await load();
  const router = fakeRouter();
  const server = createServer({ router, stateDir: path.join(dir, "d2") });
  const start = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 1 } } })));
  // As the SAP GUI server answers: VERTEX keeps a recording by session.
  assert.equal(start.session, "diag/0/1");
  assert.equal(start.state.REVISION, 2);
  assert.match(router.sent[0].text, /^STATEFILE .*state-0-1\.json$/);
  assert.equal(router.sent[0].okcode, "=_TOOL_WRP1_START");
  assert.equal(router.sent[0].field, "G_INPUT_PARAMETER-VALUE");
  const step = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 2, action: "F5" } } })));
  assert.equal(step.session, "diag/0/1");
  assert.equal(step.state.REVISION, 3);
  assert.equal(step.state.STACK[0].LINE, 30);
  const stale = await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 2, action: "F5" } } });
  assert.equal(stale.isError, true);
  assert.match(text(stale), /Stale revision 2/);
  assert.equal(router.sent.length, 2);
});

test("RUN_TO goes as one command with its target", async () => {
  const { createServer } = await load();
  const router = fakeRouter();
  const server = createServer({ router, stateDir: path.join(dir, "d3") });
  await server.handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 1 } } });
  await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 2, action: "RUN_TO", program: "ZLAB", include: "ZLAB", line: 36 } } });
  assert.equal(router.sent[1].text, "RUN_TO ZLAB ZLAB 36");
});

test("actions without a DIAG command are refused before anything is sent", async () => {
  const { createServer } = await load();
  const router = fakeRouter();
  const server = createServer({ router, stateDir: path.join(dir, "d4") });
  const r = await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 1, action: "SET_BREAKPOINT" } } });
  assert.equal(r.isError, true);
  assert.match(text(r), /SET_BREAKPOINT is not available over DIAG/);
  assert.equal(router.sent.length, 0);
});

test("a step before smd_start, and a debugger without the script, are refused", async () => {
  const { createServer } = await load();
  const before = await createServer({ router: fakeRouter(), stateDir: path.join(dir, "d5") }).handle({ method: "tools/call", params: { name: "smd_state", arguments: { connection: 0, session: 1 } } });
  assert.match(text(before), /Call smd_start/);
  const none = await createServer({ router: fakeRouter({ fields: {} }), stateDir: path.join(dir, "d6") }).handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 1 } } });
  assert.match(text(none), /not loaded in the debugger's Script Wrapper/);
  const other = await createServer({ router: fakeRouter(), stateDir: path.join(dir, "d7") }).handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 0 } } });
  assert.match(text(other), /not the ABAP Debugger/);
});

test("unknown arguments are invalid parameters, not tool errors", async () => {
  const { createServer } = await load();
  const server = createServer({ router: fakeRouter(), stateDir: path.join(dir, "d8") });
  await assert.rejects(server.handle({ method: "tools/call", params: { name: "smd_state", arguments: { connection: 0, session: 1, extra: 1 } } }), /Unknown argument/);
});

test("a step that ends the program fails at once instead of waiting for a state", async () => {
  const { createServer } = await load();
  const router = fakeRouter({ endsOn: "F8" });
  const server = createServer({ router, stateDir: path.join(dir, "d9") });
  await server.handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 1 } } });
  const started = Date.now();
  const r = await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 2, action: "F8" } } });
  assert.equal(r.isError, true);
  assert.match(text(r), /debugger has not answered and session 0 shows SAP Easy Access/);
  assert.ok(Date.now() - started < 5000);
});

test("F5 with steps goes as one command, and steps belong to F5 only", async () => {
  const { createServer } = await load();
  const router = fakeRouter();
  const server = createServer({ router, stateDir: path.join(dir, "d10") });
  await server.handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 1 } } });
  const step = await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 2, action: "F5", steps: 10 } } });
  assert.equal(step.isError, false);
  assert.equal(router.sent.at(-1).text, "F5 10");
  await assert.rejects(server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 3, action: "F8", steps: 10 } } }), /belongs to F5/);
  assert.equal(router.sent.length, 2);
});

test("F8_STEPS and flow record a block as the GUI scripting servers answer it", async () => {
  const { createServer } = await load();
  const router = fakeRouter();
  const server = createServer({ router, stateDir: path.join(dir, "d11") });
  await server.handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 1 } } });
  const steps = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 2, action: "F8_STEPS" } } })));
  assert.equal(router.sent.at(-1).text, "F8_STEPS");
  assert.equal(steps.recording_id, "8a7b6c5d-1234-4567-8901-abcdefabcdef");
  assert.equal(steps.program, "ZLAB");
  assert.deepEqual(steps.initial_stack, [{ PROGRAM: "ZLAB", LINE: 20 }]);
  assert.equal(steps.state.FLOW_BASE, undefined);
  const flow = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "flow", arguments: { connection: 0, session: 1, revision: 3 } } })));
  assert.equal(router.sent.at(-1).text, "FLOW");
  // The stack before the block is where the stack changes of a flow block start.
  assert.deepEqual(flow.state.FLOW_BASE, [{ PROGRAM: "ZLAB", LINE: 30 }]);
  assert.deepEqual(flow.initial_stack, [{ PROGRAM: "ZLAB", LINE: 30 }]);
  const plain = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 4, action: "F6" } } })));
  assert.equal(plain.recording_id, undefined);
  await assert.rejects(server.handle({ method: "tools/call", params: { name: "flow", arguments: { connection: 0, session: 1 } } }), /Expected revision/);
});

test("smd_profile writes the profile to a file the script reads, and null switches it off", async () => {
  const { createServer } = await load();
  const router = fakeRouter();
  const server = createServer({ router, stateDir: path.join(dir, "d12") });
  await server.handle({ method: "tools/call", params: { name: "smd_start", arguments: { connection: 0, session: 1 } } });
  const profile = { record: ["ZCL_FREIGHT*"], skip: ["ZCL_LOGGER"], depth: 3, skip_rfc: true, variables: [{ routine: "CALCULATE", name: "LS_RESULT" }] };
  const on = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "smd_profile", arguments: { connection: 0, session: 1, profile } } })));
  assert.match(router.sent.at(-1).text, /^PROFILE .*profile-0-1\.json$/);
  assert.deepEqual(JSON.parse(on.state.PROFILE), profile);
  const off = JSON.parse(text(await server.handle({ method: "tools/call", params: { name: "smd_profile", arguments: { connection: 0, session: 1, profile: null } } })));
  assert.equal(router.sent.at(-1).text, "PROFILE OFF");
  assert.equal(off.state.PROFILE, "");
  await assert.rejects(server.handle({ method: "tools/call", params: { name: "smd_profile", arguments: { connection: 0, session: 1 } } }), /Expected profile/);
  const before = await createServer({ router: fakeRouter(), stateDir: path.join(dir, "d13") }).handle({ method: "tools/call", params: { name: "smd_profile", arguments: { connection: 0, session: 1, profile } } });
  assert.match(text(before), /Call smd_start/);
});

test("smd_path: the right run fills a file, the wrong run is searched with it, and next goes on", async () => {
  const { createServer } = await load();
  const router = fakeRouter();
  const server = createServer({ router, stateDir: path.join(dir, "d14") });
  const at = { connection: 0, session: 1 };
  const call = (name, args) => server.handle({ method: "tools/call", params: { name, arguments: { ...at, ...args } } });
  const { state } = JSON.parse(text(await call("smd_start")));
  const source = "smd-path/1\r\nvalue GV_SUM\r\n";
  const kept = JSON.parse(text(await call("smd_path", { revision: state.REVISION, action: "record", path: source })));
  assert.match(kept.path_file, /path-0-1\.txt$/);
  assert.equal(router.sent.at(-1).text, "PATH_RECORD " + kept.path_file);
  assert.equal(fs.readFileSync(kept.path_file, "utf8"), source);
  const found = JSON.parse(text(await call("smd_path", { revision: kept.state.REVISION, action: "search", path_file: kept.path_file })));
  assert.equal(router.sent.at(-1).text, "PATH_SEARCH " + kept.path_file);
  assert.equal(found.state.REASON, "path_found");
  assert.equal(found.path_file, undefined);
  await call("smd_path", { revision: found.state.REVISION, action: "next" });
  assert.equal(router.sent.at(-1).text, "PATH_NEXT");
  assert.match(text(await call("smd_path", { revision: 1, action: "next" })), /Stale revision/);
  const sent = router.sent.length;
  for (const args of [{ action: "record" }, { action: "search" }, { action: "next", path: source }, { action: "walk" },
    { action: "search", path_file: path.join(dir, "elsewhere", "path-0-1.txt") }, { action: "search", path_file: path.join(dir, "d14", "state-0-1.json") }])
    await assert.rejects(call("smd_path", { revision: 1, ...args }), /path|Invalid/);
  assert.equal(router.sent.length, sent);
});
