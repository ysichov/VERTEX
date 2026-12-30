"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { discover, record, serverOf } = require("../diag-recorder");

/* The SAP GUI DIAG server as debuggerTool answers it: each block stops with the next reason of REASONS. */
function fakeCall(reasons, { debuggers } = {}) {
  const calls = [];
  let revision = 1;
  const call = async (tool, args) => {
    calls.push({ tool, args });
    if (tool === "smd_discover") return { debuggers: debuggers || [{ id: "diag/0/1", connection: 0, session: 1, script_loaded: true }] };
    if (tool === "smd_start") return { state: { STATUS: "stopped", REVISION: revision } };
    if (tool === "smd_profile") return { state: { STATUS: "stopped", REVISION: ++revision, PROFILE: JSON.stringify(args.profile) } };
    assert.equal(args.revision, revision, "every block goes on from the revision the last answer gave");
    const reason = reasons.shift();
    const state = { STATUS: reason === "ended" ? "ended" : "stopped", REASON: reason, REVISION: ++revision,
      MCP_TRACE: [{ LINE: 1 }, { LINE: 2 }], FLOW_CHANGES: [{ REMOVED: 0, PUSHED: [] }] };
    return { state, summary: { replay: "C:/runs/r.vertex-debug.json" } };
  };
  return { call, calls };
}

test("a recording goes on across block limits and stops at the first other reason", async () => {
  const { call, calls } = fakeCall(["limit", "volume", "breakpoint"]);
  const heard = [];
  const profile = { record: ["ZCL_ORDER"], depth: 2 };
  const result = await record(call, { connection: 0, session: 1, mode: "F8", profile }, { progress: event => heard.push(event.reason) });
  assert.deepEqual(calls.map(c => c.tool), ["smd_start", "smd_profile", "smd_step", "smd_step", "smd_step"]);
  assert.deepEqual(calls[1].args, { connection: 0, session: 1, profile });
  assert.ok(calls.slice(2).every(c => c.args.action === "F8"));
  assert.deepEqual(heard, ["limit", "volume", "breakpoint"]);
  assert.deepEqual(result, { status: "stopped", reason: "breakpoint", message: undefined, blocks: 3, positions: 6, replay: "C:/runs/r.vertex-debug.json" });
});

test("a trial run uses flow or F8_STEPS, and a profile left undefined is not sent", async () => {
  const flow = fakeCall(["ended"]);
  const ended = await record(flow.call, { connection: 0, session: 1, mode: "FLOW" });
  assert.deepEqual(flow.calls.map(c => c.tool), ["smd_start", "flow"]);
  assert.equal(ended.status, "ended");
  assert.equal(ended.positions, 1);
  const steps = fakeCall(["event_end"]);
  const off = await record(steps.call, { connection: 0, session: 1, mode: "F8_STEPS", profile: null });
  assert.deepEqual(steps.calls.map(c => c.tool), ["smd_start", "smd_profile", "smd_step"]);
  assert.equal(steps.calls[1].args.profile, null);
  assert.equal(steps.calls[2].args.action, "F8_STEPS");
  assert.equal(off.reason, "event_end");
  await assert.rejects(record(steps.call, { connection: 0, session: 1, mode: "F9" }), /Unknown recording mode/);
});

test("Stop ends the run between two blocks, and a block not saved for replay fails loudly", async () => {
  const { call, calls } = fakeCall(["limit", "limit", "limit"]);
  let blocks = 0;
  const result = await record(call, { connection: 0, session: 1, mode: "F8" }, { progress: () => blocks++, stopped: () => blocks === 2 });
  assert.equal(result.reason, "stopped");
  assert.equal(calls.filter(c => c.tool === "smd_step").length, 2);
  const failing = async (tool, args) => tool === "smd_start" ? { state: { STATUS: "stopped", REVISION: 1 } }
    : { state: { STATUS: "stopped", REASON: "limit", REVISION: args.revision + 1 }, summary: { replayError: "disk full" } };
  await assert.rejects(record(failing, { connection: 0, session: 1, mode: "F8" }), /not saved for replay: disk full/);
  // The program ended in a block and closed the debugger: the blocks before it stay openable.
  let n = 0;
  const closing = async (tool, args) => {
    if (tool === "smd_start") return { state: { STATUS: "stopped", REVISION: 1 } };
    if (++n === 2) throw new Error("the program ended and closed the debugger");
    return { state: { STATUS: "stopped", REASON: "limit", REVISION: args.revision + 1 }, summary: { replay: "C:/runs/r.vertex-debug.json" } };
  };
  await assert.rejects(record(closing, { connection: 0, session: 1, mode: "F8" }), error => error.replay === "C:/runs/r.vertex-debug.json" && error.blocks === 1);
});

test("discover finds the one debugger with the script, and says what is missing", async () => {
  assert.equal((await discover(fakeCall([]).call)).debugger.id, "diag/0/1");
  await assert.rejects(discover(fakeCall([], { debuggers: [] }).call), /No ABAP Debugger was found/);
  await assert.rejects(discover(fakeCall([], { debuggers: [{ id: "diag/0/1", script_loaded: false }] }).call), /not loaded in the Script Wrapper/);
  const two = [{ id: "diag/0/1", script_loaded: true }, { id: "diag/1/1", script_loaded: true }];
  const both = await discover(fakeCall([], { debuggers: two }).call);
  assert.equal(both.debugger, null, "two debuggers: the reader chooses");
  assert.equal((await discover(fakeCall([], { debuggers: two }).call, "diag/1/1")).debugger.id, "diag/1/1");
  await assert.rejects(discover(fakeCall([], { debuggers: two }).call, "diag/2/1"), /no longer open/);
});

test("a script that does not know skip_events records nothing: it would record the events unasked", async () => {
  const profile = { skip_events: [{ name: "INITIALIZATION", include: "ZINC", line_from: 4, line_to: 6 }] };
  const old = fakeCall([]);
  await assert.rejects(record(old.call, { connection: 0, session: 1, mode: "F8", profile }), /cannot leave events out/);
  assert.deepEqual(old.calls.map(c => c.tool), ["smd_start", "smd_profile"]);
  const now = fakeCall(["ended"]);
  const call = async (tool, args) => { const answer = await now.call(tool, args);
    if (tool === "smd_profile") answer.state.PROFILE = "profile: record all; events passed INITIALIZATION ZINC:4-6"; return answer; };
  assert.equal((await record(call, { connection: 0, session: 1, mode: "F8", profile })).status, "ended");
});

test("through GUI scripting any open ABAP Debugger will do, and what was not checked is said", async () => {
  assert.equal(serverOf("scripting"), "GUI<->ABAP Script");
  assert.equal(serverOf("diag"), "SAP GUI DIAG");
  assert.throws(() => serverOf(undefined), /Unknown way/);
  const one = { id: "/app/con[0]/ses[1]", connection: 0, session: 1 }, two = { id: "/app/con[1]/ses[1]", connection: 1, session: 1 };
  assert.deepEqual(await discover(fakeCall([], { debuggers: [one] }).call, undefined, "scripting"), { debugger: one, ready: [one] });
  assert.equal((await discover(fakeCall([], { debuggers: [one, two] }).call, undefined, "scripting")).debugger, null);
  assert.equal((await discover(fakeCall([], { debuggers: [one, two] }).call, two.id, "scripting")).debugger, two);
  const busy = async () => ({ debuggers: [], skipped: ["/app/con[0]/ses[1] busy"] });
  await assert.rejects(discover(busy, undefined, "scripting"), /through SAP GUI Scripting.*Not checked: .*ses\[1\] busy/);
  await assert.rejects(discover(fakeCall([], { debuggers: [one] }).call, two.id, "scripting"), /no longer open/);
});

test("a debugger closed by the program's end, and a profile SAP refused, are errors", async () => {
  let n = 0;
  const closed = async (tool, args) => tool === "smd_start" ? { state: { STATUS: "stopped", REVISION: 1 } }
    : ++n === 2 ? { status: "debugger_closed" } : { state: { STATUS: "stopped", REASON: "limit", REVISION: args.revision + 1 }, summary: { replay: "r" } };
  await assert.rejects(record(closed, { connection: 0, session: 1, mode: "F8" }), error => /closed the debugger/.test(error.message) && error.replay === "r" && error.blocks === 1);
  const calls = [];
  const refused = async tool => { calls.push(tool); return { state: { STATUS: "stopped", REVISION: 2, MESSAGE: "Profile not taken: TABLE_ROWS must be a whole number; no profile is active" } }; };
  await assert.rejects(record(refused, { connection: 0, session: 1, mode: "F8", profile: { table_rows: "x" } }), /Profile not taken/);
  assert.deepEqual(calls, ["smd_start", "smd_profile"]);
});
