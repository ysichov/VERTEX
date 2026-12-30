"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const home = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-sap-gui-java-"));
process.env.SAP_GUI_MCP_HOME = home;
const { sapGuiProcess } = require("../sap-gui-java/bridge-client");
const { screens } = require("../sap-gui-java/gui");
const { Recording, history, source, runFolder } = require("../sap-gui-java/report");
const { createServer, TOOLS } = require("../sap-gui-java/server");
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

/* SAP GUI in miniature: controls by full id with their properties; methods are functions of the control. */
function fakeGui(controls, windows) {
  const pressed = [];
  const at = id => { if (!controls[id]) throw new Error("No SAP GUI object " + id); return controls[id]; };
  const prop = (id, name) => name.split(".").reduce((value, part) => value && value[part], at(id));
  return {
    pressed,
    sessions: async () => windows.map(w => ({ id: w.id, busy: !!w.busy })),
    busy: async id => !!windows.find(w => w.id === id)?.busy,
    find: async (base, id) => { const full = id ? base + "/" + id : base; return controls[full] ? { $id: full } : null; },
    get: async (id, ...names) => Object.fromEntries(names.map(name => [name, prop(id, name) ?? ""])),
    read: async (id, name) => prop(id, name),
    set: async (id, member, value) => { const parts = member.split("."), last = parts.pop(); parts.reduce((v, p) => v[p], at(id))[last] = value; if (at(id).onSet) at(id).onSet(member, value); },
    call: async (id, member, ...args) => { pressed.push([id, member, ...args]); const f = at(id)[member]; return typeof f === "function" ? f(...args) : f; },
    callWait: async (ms, id, member, ...args) => { pressed.push([id, member, ...args]); const f = at(id)[member]; return typeof f === "function" ? f(...args) : f; },
    walk: async (id, names) => ({ items: Object.keys(controls).filter(key => key.startsWith(id + "/") && controls[key].visible !== false)
      .map(key => Object.fromEntries([["depth", key.slice(id.length).split("/").length - 1], ...names.map(n => [n, n === "Id" ? key : controls[key][n] ?? ""])])) }),
    list: async () => []
  };
}

test("the tools and their arguments are those of sap-gui-mcp.exe", async () => {
  assert.deepEqual(TOOLS().map(tool => tool.name), ["sap_run_report", "smd_history", "smd_source", "sap_sessions", "sap_screen", "sap_grid", "sap_open_row",
    "sap_tree", "sap_open_node", "sap_fill", "sap_press", "sap_transaction", "smd_discover", "smd_state", "flow", "smd_step", "smd_start", "smd_profile"]);
  let bridged = 0;
  const lines = [];
  const server = createServer({ connectGui: async () => { bridged++; throw new Error("no SAP GUI"); }, write: line => lines.push(JSON.parse(line)) });
  await server.line(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
  assert.equal(lines[0].result.tools.length, 18);
  await server.line(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "sap_screen", arguments: { connection: 0, session: 0, extra: 1 } } }));
  assert.match(lines[1].error.message, /Unknown argument/);
  await server.line(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "smd_step", arguments: { connection: 0, session: 1, revision: 1, action: "F8", line: 3 } } }));
  assert.match(lines[2].error.message, /Unknown argument/, "a target only goes with RUN_TO, F8_STEPS and SET_BREAKPOINT");
  assert.equal(bridged, 0, "nothing reaches SAP GUI before the arguments are valid");
  await server.line(JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "sap_sessions", arguments: {} } }));
  assert.equal(lines[3].result.isError, true);
  assert.match(lines[3].result.content[0].text, /no SAP GUI/);
});

test("the running SAP GUI for Java and its own Java are found in the process list", () => {
  const found = sapGuiProcess(() => "  101 /usr/bin/other\n 69965 /Applications/SAPGUI 8.10rev10.app/Contents/MacOS/SAPGUI\n");
  assert.deepEqual(found, { pid: "69965", app: "/Applications/SAPGUI 8.10rev10.app",
    bin: require("node:path").join("/Applications/SAPGUI 8.10rev10.app", "Contents/Resources/jre/Contents/Home/bin") });
  assert.equal(sapGuiProcess(() => " 1 /sbin/launchd\n"), null);
});

test("F8 blocks join into numbered steps with changed values and table deltas, readable by smd_history and smd_source", () => {
  const stop = (line, level, extra = {}) => ({ PROGRAM: "ZREP", INCLUDE: "ZREP", LINE: line, STACKLEVEL: level, EVENTTYPE: "EVENT", EVENTNAME: "START-OF-SELECTION", ACTIVATION: 1, ...extra });
  const recording = new Recording();
  recording.start({ STACK: [stop(1, 1)] });
  recording.add({ INITIAL_VALUES: [{ STEP: 0, NAME: "LV_A", VALUE: "1" }], CHANGES: [{ STEP: 2, NAME: "LV_A", NEW_VALUE: "2", LOCATION: { INCLUDE: "ZREP", LINE: 2 } }],
    TABLES: [{ STEP: 1, NAME: "LT", ROWS_JSON: ['{"ID":"1"}', '{"ID":"2"}'] }], MCP_TRACE: [stop(2, 1), stop(3, 1)] });
  recording.add({ INITIAL_VALUES: [], CHANGES: [], TABLES: [{ STEP: 1, NAME: "LT", IS_DELTA: true, DELTA_FROM: 2, DELTA_DEL: 1, ROWS_JSON: ['{"ID":"9"}'] }],
    MCP_TRACE: [stop(4, 1)], HISTORY_TRUNCATED: "X" });
  assert.deepEqual(recording.steps.map(s => s.line), [1, 2, 3, 4]);
  assert.deepEqual(recording.steps[0].changes, [{ name: "LV_A", value: "1" }]);
  assert.deepEqual(recording.steps[1].changes[0], { name: "LT", from: 1, deleted: 0, rows: [{ ID: "1" }, { ID: "2" }], count: 2 });
  assert.deepEqual(recording.steps[2].changes, [{ name: "LV_A", value: "2", old: "1", by_include: "ZREP", by_line: 2 }]);
  assert.deepEqual(recording.steps[3].changes, [{ name: "LT", from: 2, deleted: 1, rows: [{ ID: "9" }], count: 2 }]);
  assert.equal(recording.truncated, true);

  fs.mkdirSync(runFolder(), { recursive: true });
  const run = { run_id: "12345678-aaaa-bbbb-cccc-1234567890ab", program: "ZREP", system: "E19", client: "100", selection: {}, complete: true,
    steps: recording.steps, sources: { ZREP: ["REPORT zrep.", "lv_a = 2."] } };
  fs.writeFileSync(path.join(runFolder(), run.run_id + ".json"), JSON.stringify(run));
  const text = history({ run_id: "12345678", variable: "LV_A" });
  assert.match(text, /#3 c1 l1 ZREP START-OF-SELECTION ZREP:3\n  LV_A: '1' -> '2'  by ZREP:2/);
  assert.doesNotMatch(text, /#2 /, "steps without the variable are left out");
  assert.equal(source({ run_id: "12345678", include: "zrep", from_line: 2 }), "2: lv_a = 2.\n");
  assert.throws(() => source({ run_id: "12345678", include: "ZOTHER" }), /did not go through ZOTHER. Includes: ZREP/);
});

test("a paged snapshot is joined from any page of its cycle", async () => {
  const shared = screens(fakeGui({}, []));
  const body = Buffer.from(JSON.stringify({ PROTOCOL: "smd-mcp/1", REVISION: 4, STATUS: "stopped" }));
  const page = offset => JSON.stringify({ PROTOCOL: "smd-page/1", REVISION: 4, TOTAL: body.length, OFFSET: offset,
    PAYLOAD: body.subarray(offset, Math.min(body.length, offset + 20)).toString("base64") });
  let next = 40;
  const state = await shared.assemble(page(20), async () => { const text = page(next); next = (next + 20) % body.length >= next ? next + 20 : 0; if (next >= body.length) next = 0; return text; });
  assert.deepEqual(state, { PROTOCOL: "smd-mcp/1", REVISION: 4, STATUS: "stopped" });
  await assert.rejects(shared.assemble('{"PROTOCOL":"other"}', async () => ""), /Invalid MCP snapshot/);
});

test("a list is read once when SAP GUI for Java gives its whole extent as the scroll maximum", async () => {
  const w = "/app/con[0]/ses[0]";
  const controls = {
    [w]: { ActiveWindow: { Id: w + "/wnd[0]" } },
    [w + "/wnd[0]"]: {},
    [w + "/wnd[0]/usr"]: { VerticalScrollbar: { Maximum: 623, PageSize: 623, Position: 0 } },
    [w + "/wnd[0]/usr/lbl[0,0]"]: { Text: "Total" }, [w + "/wnd[0]/usr/lbl[6,0]"]: { Text: "42" }
  };
  const shared = screens(fakeGui(controls, [{ id: w }]));
  assert.equal(await shared.outputText(w), "Total 42\n");
});

test("only a classic list in a window that ran the program when the step began is left with Back", async () => {
  const report = "/app/con[0]/ses[1]", other = "/app/con[0]/ses[2]", debuggerId = "/app/con[0]/ses[3]";
  const listWindow = id => ({
    [id]: { ActiveWindow: { Id: id + "/wnd[0]", Type: "GuiMainWindow" } }, [id + "/wnd[0]"]: {},
    [id + "/wnd[0]/usr"]: { FindByName: () => { throw new Error("none"); }, VerticalScrollbar: { Maximum: 0 } },
    [id + "/wnd[0]/usr/lbl[0,0]"]: { Type: "GuiLabel", Text: "Amount 11302" }
  });
  const gui = fakeGui({ ...listWindow(report), ...listWindow(other) }, [{ id: report }, { id: other }, { id: debuggerId, busy: true }]);
  const shared = screens(gui);
  const released = await shared.releaseList(debuggerId, new Set([report]));
  assert.deepEqual(released, { window: report, text: "Amount 11302\n" });
  assert.deepEqual(gui.pressed.filter(call => call[1] === "SendVKey"), [[report + "/wnd[0]", "SendVKey", 3]]);
  assert.equal(await shared.releaseList(debuggerId, new Set([other + "x"])), null, "the user's own windows are left alone");
});

test("a table row of the compact format: an elementary line, an unreadable field and a nested table; the old cells are refused", () => {
  assert.equal(Recording.row('"A1"'), "A1");
  assert.deepEqual(Recording.row('{"ID":"1","NAME":{"#ISSUE":"No scalar representation"},"ITEMS":[{"POS":"10"},"x"]}'),
    { ID: "1", NAME: "<No scalar representation>", ITEMS: [{ POS: "10" }, "x"] });
  assert.throws(() => Recording.row('[{"NAME":"-ID","VALUE":"1"}]'), /older Smart Debugger script/);
});

test("smd_profile writes the profile, or OFF, into the request field and presses Profile; an older script is refused", async () => {
  const w = "/app/con[0]/ses[1]", shell = w + "/wnd[0]/shellcont/shell";
  const panel = names => {
    const state = { PROTOCOL: "smd-mcp/1", REVISION: 7, STATUS: "stopped" }, written = [];
    const output = { Type: "GuiShell", SubType: "TextEdit", Text: JSON.stringify(state) };
    const controls = {
      [w]: { ActiveWindow: { Id: w + "/wnd[0]", Text: "ABAP Debugger" } }, [w + "/wnd[0]"]: {}, [w + "/wnd[0]/shellcont"]: {},
      [shell + "[0]"]: { Type: "GuiShell", SubType: "Toolbar", ButtonCount: names.length, GetButtonId: i => names[i],
        PressButton: name => { assert.equal(name, "PROFILE"); written.push(controls[shell + "[1]"].Text); output.Text = JSON.stringify({ ...state, REVISION: ++state.REVISION, PROFILE: "x" }); } },
      [shell + "[1]"]: { Type: "GuiShell", SubType: "TextEdit", Text: "" },
      [shell + "[2]"]: output
    };
    return { written, shared: screens(fakeGui(controls, [{ id: w }])) };
  };
  const now = panel(["SMD_MCP_V1", "PROFILE"]), profile = { skip: ["LCL_X=>RUN"], variables: [{ name: "<LS>" }] };
  assert.equal((await now.shared.snapshot({ connection: 0, session: 1, profile }, "PROFILE", false)).state.REVISION, 8);
  assert.equal((await now.shared.snapshot({ connection: 0, session: 1, profile: null }, "PROFILE", false)).state.REVISION, 9);
  assert.deepEqual(now.written, [JSON.stringify(profile), "OFF"]);
  const old = panel(["SMD_MCP_V1"]);
  await assert.rejects(old.shared.snapshot({ connection: 0, session: 1, profile }, "PROFILE", false), /Update the Smart Debugger script/);
  assert.deepEqual(old.written, []);
  const server = createServer({ connectGui: async () => { throw new Error("no SAP GUI"); }, write: () => { } });
  await assert.rejects(server.call("smd_profile", { connection: 0, session: 1 }), /Expected profile/);
  await assert.rejects(server.call("smd_profile", { connection: 0, session: 1, profile: [] }), /Expected profile/);
});
