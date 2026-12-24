"use strict";
const flowGraph = require("../../org.vertex.abap.ui/resources/vertex-flow-graph.js");
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm"), path = require("node:path");
const page = require("node:fs").readFileSync(path.resolve(__dirname, "../pages/visual-debug.html"), "utf8").replace(/\r\n/g, "\n");
const part = (from, to) => page.slice(page.indexOf(from), page.indexOf(to));
// A one-line helper function of the page, by name.
const line = name => { const at = page.indexOf("function " + name + "("); return page.slice(at, page.indexOf("\n", at) + 1); };

test("Max speed yields a browser frame between recorded stops", async () => {
  const shown = [], frames = [], controls = {fplay:{},fspeed:{value:"0"}};
  const context = vm.createContext({$: id=>controls[id], playing:null, replayAt:0, stops:()=>3,
    showStop:async index=>shown.push(index), requestAnimationFrame:callback=>frames.push(callback),
    drawPos() {}, replay() {}, failed:assert.fail});
  vm.runInContext(part("var playSpeed=0", "function drawPos("), context);
  vm.runInContext(part('$("fplay").onclick=function(){', "/* A standard block"),context);
  controls.fplay.onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(shown,[0]);
  assert.equal(frames.length,1);
  frames.shift()();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(shown,[0,1]);
});

test("The Source toggle hides and restores the code pane", () => {
  const classes = new Set();
  const button = {classList: {toggle: () => classes.has("source-hidden")}, setAttribute(name, value) {this[name] = value;}};
  const body = {classList: {toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)}};
  const context = vm.createContext({$: () => button, document: {body}});
  vm.runInContext(part('$("sourceToggle").onclick', "/* ---------- hover"), context);
  button.onclick();
  assert.ok(classes.has("source-hidden"));
  assert.equal(button["aria-pressed"], "false");
  button.onclick();
  assert.ok(!classes.has("source-hidden"));
  assert.equal(button["aria-pressed"], "true");
});

test("Opening a recorded method from Flow labels the source without using its URI", async () => {
  const include = "ZCL_SDE_DDIC".padEnd(30, "=") + "CM001";
  const url = "vertex-source:/mcp/" + encodeURIComponent(include);
  const source = {textContent: ""};
  const context = vm.createContext({
    $: () => source, norm: value => String(value || "").toLowerCase(),
    object: {url: "program", name: "ZSDE2"}, shown: {url: "program", name: "ZSDE2"},
    flow: {timeline: [{at: {url}, stack: [{unit: "GET_TEXT_TABLE"}]}]},
    texts: {[url.toLowerCase()]: ["METHOD get_text_table."]},
    drawSource() {}, markSource() {}, scrollTo() {}
  });
  vm.runInContext(part("function recordedName(", "function showStop("), context);
  vm.runInContext(part("function show(url,name,line)", '$("home").onclick'), context);
  await context.show(url, "", 1);
  assert.equal(context.shown.name, "ZCL_SDE_DDIC=>GET_TEXT_TABLE");
  await context.show(url, url, 1);
  assert.equal(source.textContent, "ZCL_SDE_DDIC=>GET_TEXT_TABLE");
});

test("Source names a function module instead of its generated include", async () => {
  const address = include => "vertex-source:/mcp/" + include;
  const fn = {unit: "ZHR_VALID", unitType: "FUNCTION", include: "LZHR_FGU01"};
  const form = {unit: "SAVE", unitType: "FORM", include: "LZHR_FGF01"};
  const context = vm.createContext({
    $: () => ({}), norm: value => String(value || "").toLowerCase(),
    object: {}, shown: {}, texts: {}, flow: {timeline: [{stack: [form, fn]}]},
    drawSource() {}, markSource() {}, scrollTo() {}
  });
  vm.runInContext(part("function recordedName(", "function showStop("), context);
  vm.runInContext(part("function show(url,name,line)", '$("home").onclick'), context);
  for (const [include, name] of [["LZHR_FGU01", "ZHR_VALID"], ["LZHR_FGF01", "LZHR_FGF01"], ["LZHR_FGU02", "LZHR_FGU02"]]) {
    context.texts[address(include).toLowerCase()] = [""];
    await context.show(address(include), "", 1);
    assert.equal(context.shown.name, name);
  }
  // A live stop has no timeline yet: the name comes from the frames it stands in.
  context.flow = {};
  context.picture = {stopped: {frames: [fn]}};
  context.texts["/sap/fm"] = [""];
  await context.show("/sap/fm", "LZHR_FGU01", 1);
  assert.equal(context.shown.name, "ZHR_VALID");
});

test("The next replay button advances one stop without starting playback", () => {
  const positions = [];
  const buttons = {fprev: {}, fforward: {}, fnext: {}, fplay: {click: () => assert.fail("Playback started")}};
  const context = vm.createContext({$: id => buttons[id], replay: index => positions.push(index),
    replayAt: 0, playing: null, stops: () => 3});
  vm.runInContext(part("var playSpeed=0", "function drawPos("), context);
  vm.runInContext(part('$("fprev").onclick', '$("ffirst").onclick'), context);
  buttons.fforward.onclick();
  context.replayAt = 1;
  buttons.fforward.onclick();
  context.replayAt = 2;
  buttons.fforward.onclick();
  context.replayAt = 0;
  context.playing = {};
  buttons.fforward.onclick();
  assert.deepEqual(positions, [1, 2]);
});

test("Saved SAP replay keeps the entry step of each standard-code section", () => {
  const timeline = ["SAPLSMTR_NAVIGATION", "Z_ACE", "CL_GUI_COLUMN_TREE", "CL_GUI_CONTROL", "SAPLZTOOLS", "SAPMSSY0", "SAPLSYST"]
    .map(program => ({ stack: [{ program }], cur: { owner: "Z_ACE" } }));
  const positions = [], controls = { fprev: {}, fforward: {}, fnext: {}, ffirst: {}, flast: {}, fslide: { value: "4" } };
  const context = vm.createContext({
    INITIAL: { savedRecord: {} }, flow: { timeline }, replayAt: 1, playing: null, showSapStandard: false,
    stops: () => timeline.length, $: id => controls[id], replay: index => positions.push(index)
  });
  vm.runInContext(line("customer") + part("var playSpeed=0", "function drawPos("), context);
  vm.runInContext(part('$("fprev").onclick', '$("fplay").onclick=function(){'), context);
  context.updateReplayStops();
  assert.equal(context.replayCount(), 5);
  assert.deepEqual(Array.from(context.replayStops), [0, 1, 2, 4, 5]);
  controls.fforward.onclick();
  controls.fslide.oninput();
  context.replayAt = 4;
  controls.fprev.onclick();
  assert.deepEqual(positions, [2, 4, 2]);
  context.showSapStandard = true;
  context.updateReplayStops();
  assert.equal(context.replayCount(), 7);
  controls.fforward.onclick();
  assert.equal(positions.at(-1), 5);
});

test("Watch Follow adds the calculation's renamed variable names, before a run as well", async () => {
  const asked = [], nodes = { watchwhen: { value: ">= 10" } };
  const context = vm.createContext({ setTimeout() {}, watchOpen: () => true, INITIAL: {}, picture: {}, replayAt: null, series: null,
    staticVars: { object_name: "ZREP", object_type: "PROG", line: 7 }, object: {}, sliceAnswers: {}, sdeOrigin() {},
    $: id => nodes[id] || (nodes[id] = {}), notice() {}, failed: error => { throw error; }, showWatch() {}, drawWatchpoints() {},
    watchList: () => [], debug: async () => assert.fail("nothing is set before a stop"), refresh: async () => {},
    askOrigin: async request => { asked.push(request); return { points: [{ names: ["LS_VAR-COUNT", "LV_RATE"] }], aliases: ["CS_VAR-COUNT"] }; } });
  vm.runInContext(part("function watchCondition(name,when){", "/* Where a recorded stop stands"), context);
  await vm.runInContext('watchFollow("LS_VAR-COUNT")', context);
  assert.deepEqual(asked.map(r => [r.object_name, r.line, r.variable]), [["ZREP", 7, "LS_VAR-COUNT"]]);
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(watchRows.map(r=>[r.name,r.when,r.from||'']))", context)),
    [["LS_VAR-COUNT", ">= 10", ""], ["CS_VAR-COUNT", ">= 10", "LS_VAR-COUNT"]]);

  const calls = [];
  context.debug = async (command, args) => { calls.push([command, args.name, args.condition]); return { id: args.name }; };
  context.picture = { stopped: { frames: [{ program: "ZREP", unit: "X" }] } };
  await vm.runInContext("armWatches()", context);
  assert.deepEqual(calls, [["watchpointAdd", "LS_VAR-COUNT", "LS_VAR-COUNT >= 10"], ["watchpointAdd", "CS_VAR-COUNT", "CS_VAR-COUNT >= 10"]]);
  await vm.runInContext("armWatches()", context);
  assert.equal(calls.length, 2, "not tried again in the same routine");
});

test("a watch condition is split into the listed comparison and its value, and put together again", () => {
  const context = vm.createContext({});
  vm.runInContext(part("var WATCH_OPS=", "function watchCell(cell,w,key){"), context);
  for (const [when, op, text] of [["", "", ""], [">= 10", ">=", "10"], ["= 'DONE'", "=", "DONE"], ["<> '001'", "<>", "'001'"], ["= 'it''s'", "=", "it's"], ["= ''", "=", "''"]]) {
    const parts = vm.runInContext(`watchParts(${JSON.stringify(when)})`, context);
    assert.deepEqual([parts.op, parts.text], [op, text]);
    if (op) assert.equal(op + " " + vm.runInContext(`watchLiteral(${JSON.stringify(text)})`, context), when);
  }
  assert.equal(vm.runInContext('watchParts("> 5 AND X = 1").other', context), true);
});

test("a variable watched from a menu takes the condition of its window, not the field at the top", async () => {
  const nodes = { watchwhen: { value: ">= 10" } };
  const context = vm.createContext({ setTimeout() {}, INITIAL: {}, picture: {}, $: id => nodes[id] || (nodes[id] = {}), window: {}, notice() {}, failed: error => { throw error; },
    showWatch() {}, drawWatchpoints() {}, readWatched() {}, watchReady: () => false, saveWatch() {} });
  vm.runInContext(part("var WATCH_NAME=", "/* Where a recorded stop stands"), context);
  await vm.runInContext('addWatchpoint("ls_a-b","> 5")', context);
  await vm.runInContext('addWatchpoint("lv_c","")', context);
  await vm.runInContext('addWatchpoint("lv_d")', context);
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(watchRows.map(r=>[r.name,r.when]))", context)),
    [["LS_A-B", "> 5"], ["LV_C", ""], ["LV_D", ">= 10"]]);
});

test("a changed watch condition replaces the watchpoints of the variable and of its other names", async () => {
  const calls = [], rows = [{ name: "LS_R-AMOUNT", when: "", id: "1", follow: true }, { name: "CS_R-AMOUNT", when: "", id: "2", from: "LS_R-AMOUNT" }, { name: "LV_X", when: "", id: "3" }];
  const context = vm.createContext({ watchRows: rows, watchHits: [], picture: { stopped: {}, watchpoints: [{ id: "1" }, { id: "2" }, { id: "3" }] },
    debug: async (command, args) => { calls.push([command, args.id]); }, saveWatch() {}, drawWatchHits() {}, drawWatchpoints() {}, notice() {},
    refresh: async () => {}, armWatches: async again => { calls.push(["arm", again]); } });
  vm.runInContext(line("watchPlace") + part("function changeWatch(w,when){", "function unwatch(rows){"), context);
  await vm.runInContext('changeWatch(watchRows[0],">= 10")', context);
  assert.deepEqual(calls, [["watchpointRemove", "1"], ["watchpointRemove", "2"], ["arm", true]]);
  assert.deepEqual(rows.map(r => [r.when, r.id]), [[">= 10", undefined], [">= 10", undefined], ["", "3"]]);
  await vm.runInContext('changeWatch(watchRows[1],"= 5")', context);
  assert.deepEqual(rows.map(r => r.when), [">= 10", "= 5", ""]);
});

test("a watch is set in the transpiler before its run, in SAP only at a stop", async () => {
  const calls = [];
  for (const local of [true, false]) {
    const context = vm.createContext({ INITIAL: { local }, picture: {}, series: null, watchList() {}, drawWatchpoints() {}, refresh: async () => {},
      watchRows: [{ name: "LV_X", when: "> 0" }], setWatch: async row => { calls.push([local, row.name]); } });
    vm.runInContext(part("function watchReady(){", "/* Watch Follow: the other names"), context);
    await vm.runInContext("armWatches(true)", context);
  }
  assert.deepEqual(calls, [[true, "LV_X"]]);
});

test("a followed variable shows its value under the name it has at the stop", () => {
  const list = [{ name: "LS_RESULT-AMOUNT", when: "> 10", follow: true }, { name: "LS_CONTEXT-AMOUNT", when: "> 10", from: "LS_RESULT-AMOUNT" },
    { name: "CS_CONTEXT-AMOUNT", when: "> 10", from: "LS_RESULT-AMOUNT" }];
  const vars = (name, amount) => [{ name: "Locals", children: [{ name, value: { amount } }] }], at = (owner, depth) => ({ cur: { owner, name: "M" }, stack: Array(depth).fill({}) });
  const context = vm.createContext({ INITIAL: { local: true }, picture: {}, replayAt: null, list, flow: { timeline: [
    { ...at("ZREP", 1), vars: vars("ls_result", "0") }, { ...at("ZCL_A", 2), vars: vars("ls_context", "0") },
    { ...at("ZCL_B", 3), vars: vars("cs_context", "0") }, { ...at("ZCL_B", 3), vars: vars("cs_context", "8370,648") },
    { ...at("ZCL_B", 3), vars: [] }, { ...at("ZREP", 1), vars: vars("ls_result", "8370,648") }] } });
  vm.runInContext(line("watchText") + part("function watchSeen(w){", "/* The watched values at a live stop") + part("/* ---------- the record's changes", "function drawWatchHits"), context);
  const now = (row, stop) => { context.replayAt = stop; const n = vm.runInContext(`watchNow(list[${row}],list)`, context); return [n.name, n.value, n.reached]; };
  assert.deepEqual(now(0, 3), ["CS_CONTEXT-AMOUNT", "8370,648", true]);
  assert.deepEqual(now(0, 4), ["CS_CONTEXT-AMOUNT", "8370,648", false]);
  assert.deepEqual(now(1, 3), ["LS_CONTEXT-AMOUNT", "", false]);
  assert.deepEqual(now(0, 5), ["LS_RESULT-AMOUNT", "8370,648", true]);
});

test("the watch window finds where the record changed a watched variable", () => {
  const cur = name => ({ owner: "ZCL_A", name }), vars = value => [{ name: "Locals", children: [{ name: "LS_R", value: { AMOUNT: value } }] }];
  const context = vm.createContext({ flow: { timeline: [
    { cur: cur("RUN"), stack: [{}], vars: vars("5") },
    { cur: cur("OTHER"), stack: [{}, {}], vars: vars("99") },
    { cur: cur("RUN"), stack: [{}], vars: vars("5") },
    { cur: cur("RUN"), stack: [{}], vars: vars("12-") }] } });
  vm.runInContext(part("/* ---------- the record's changes", "function drawWatchHits"), context);
  vm.runInContext('function watchText(v){return String(v);}', context);
  const changes = vm.runInContext('recordedChanges("LS_R-AMOUNT")', context);
  assert.deepEqual(Array.from(changes, c => [c.stop, c.value]), [[0, "5"], [1, "99"], [3, "12-"]]);
  const reached = (value, when) => vm.runInContext(`watchReached(${JSON.stringify(value)},${JSON.stringify(when)})`, context);
  context.watchList = () => [{ name: "LS_R-AMOUNT", when: "> 50" }];
  assert.equal(vm.runInContext("watchStop(0)", context), 1);
  assert.equal(vm.runInContext("watchStop(1)", context), null);
  const step = (owner, depth, name, value) => ({ cur: { owner, name: "M" }, stack: Array(depth).fill({}), vars: [{ name: "Locals", children: [{ name, value }] }] });
  context.flow = { timeline: [step("ZCL_A", 1, "LS_C", "0"), step("ZCL_B", 2, "CS_C", "0"), step("ZCL_B", 2, "CS_C", "50"), step("ZCL_A", 1, "LS_C", "50"), step("ZCL_B", 2, "CS_C", "60")] };
  context.watchList = () => [{ name: "LS_C", when: "> 10", follow: true }, { name: "CS_C", when: "> 10", from: "LS_C" }];
  assert.deepEqual([0, 2, 4].map(from => vm.runInContext(`watchStop(${from})`, context)), [2, 4, null], "a value stops once under its names");
  assert.equal(reached("12-", "< 0"), true);
  assert.equal(reached("11302,0036", "> 10"), true);
  assert.equal(reached("", "= 0"), false);
  assert.equal(reached("DONE", "= 'DONE'"), true);
});

test("a value is followed from the row's menu, not by a click on it", () => {
  const nodes = {}, listeners = {}, chosen = [];
  const node = id => nodes[id] || (nodes[id] = { id, style: {}, classList: { on: false, add() { this.on = true; }, remove() { this.on = false; } } });
  const context = vm.createContext({ setTimeout() {}, failed() {}, $: node, window: { innerWidth: 800, innerHeight: 600 },
    document: { addEventListener: (type, fn) => { listeners[type] = fn; } }, chosenValue: null, followed: [], replayAt: null, flow: {},
    follow: name => { chosen.push(context.followed.includes(name) ? "" : name); } });
  vm.runInContext(part("var menuFor=", "function chooseValue(name){"), context);

  vm.runInContext('openValueMenu("LS_ORDER-ITEM", 100, 200)', context);
  assert.equal(nodes.vfollow.textContent, "Follow LS_ORDER-ITEM in the analysis");
  assert.equal(nodes.vmenu.classList.on, true);
  assert.equal(nodes.vmenu.style.left, "100px");
  nodes.vfollow.onclick();
  assert.deepEqual(chosen, ["LS_ORDER-ITEM"]);
  assert.equal(nodes.vmenu.classList.on, false);

  context.chosenValue = { name: "LS_ORDER-ITEM" };
  context.followed = ["LS_ORDER-ITEM"];
  vm.runInContext('openValueMenu("LS_ORDER-ITEM", 100, 200)', context);
  assert.equal(nodes.vfollow.textContent, "Stop following LS_ORDER-ITEM");
  nodes.vfollow.onclick();
  assert.deepEqual(chosen, ["LS_ORDER-ITEM", ""]);

  const copied = [];
  context.debug = (command, args) => { copied.push([command, args.text]); return Promise.resolve({}); };
  vm.runInContext('openValueMenu("LS_RESULT-AMOUNT", 5, 5, "12.50")', context);
  nodes.vcopyvalue.onclick();
  vm.runInContext('openValueMenu("LS_RESULT-AMOUNT", 5, 5, "12.50")', context);
  nodes.vcopyname.onclick();
  assert.deepEqual(copied, [["copy", "12.50"], ["copy", "LS_RESULT-AMOUNT"]]);
  assert.equal(nodes.vmenu.classList.on, false);

  vm.runInContext('openValueMenu("X", 1, 1)', context);
  listeners.mousedown({ target: { closest: () => null } });
  assert.equal(nodes.vmenu.classList.on, false, "a click elsewhere closes it");
});

test("a row in Variables follows no value on a click", () => {
  const end = page.indexOf("    var type=shownType(");
  const rows = page.slice(page.lastIndexOf("    n.title=path+", end), end);
  assert.match(rows, /oncontextmenu/);
  assert.doesNotMatch(rows, /n\.onclick/);
});

test("a recording run's last stop is recorded once, with the values the run had not read at it yet", async () => {
  const calls = [];
  const context = vm.createContext({ recKey: "", failed: e => { throw e; }, refresh: () => calls.push("refresh"),
    picture: { ended: 3, stopped: { at: "ZREP:17", frames: [1, 2] } }, flow: { timeline: [{}] }, drawPos() {}, showFlow() {},
    snapshot: (captured, scopes) => { calls.push(["snapshot", scopes]); return Promise.resolve(); },
    readChosenValue: pre => { calls.push(["value", pre]); return Promise.resolve(); } });
  vm.runInContext(part("function recordStop(p){", "  // The step log too") + "return true;}", context);
  context.apply = p => calls.push(["apply", vm.runInContext("recordStop", context)(p) ? "recorded again" : "not again"]);
  const end = vm.runInContext("(function(s){" + part("    var ending=Promise.resolve();", "  }).catch(failed);\n}") + "})", context);
  await end({ rec: true, snapDue: true, prescopes: { groups: [] }, valueDue: true, preread: { read: [] }, quiet: false });
  assert.deepEqual(calls, [["snapshot", { groups: [] }], ["value", { read: [] }], ["apply", "not again"], "refresh"],
    "what the step brought for the stop is kept at it, and apply does not add the stop a second time");
  calls.length = 0; context.recKey = "";
  await end({ rec: true, snapDue: true, prescopes: null, valueDue: false, quiet: true });
  assert.deepEqual(calls, [["apply", "not again"]], "a run ended by Stop reads nothing more");
});

test("a SAP record keeps the SY fields where one changed, read with the step or by name", async () => {
  const asked = []; let failing = false;
  const timeline = [{ cur: { owner: "ZREP", name: "RUN" }, stack: [1] }];
  const context = vm.createContext({ flow: { timeline }, picture: { stopped: { frames: [{ unitType: "METHOD" }] } }, INITIAL: { local: false }, localVarCache: {},
    PROMPT_SY: ["SUBRC", "TABIX"], groupKind: n => /^loc/i.test(n) ? "locals" : /^param/i.test(n) ? "params" : "", autoSaveRecord() {},
    debug: (command, args) => { asked.push([command, args]);
      if (command === "vars" && !failing) return Promise.resolve({ variables: [{ name: "SY-SUBRC", type: "I", value: "0" }, { name: "SY-TABIX", type: "I", value: "1" }] });
      return Promise.reject(new Error(failing ? "no answer" : "unexpected " + command)); } });
  vm.runInContext(part("var SY_NAMES=null", "/* The values the player shows at a recorded stop"), context);
  const snapshot = vm.runInContext("snapshot", context), scopes = value => ({ groups: [{ name: "Locals", children: [{ name: "LV_A", type: "I", value }] }] });
  const plain = value => JSON.parse(JSON.stringify(value));
  await snapshot(null, scopes("1"), { read: [{ name: "SY-SUBRC", type: "I", value: "4" }, { name: "SY-TABIX", type: "I", value: "1" }, { name: "LV_W", type: "I", value: "9" }] });
  assert.deepEqual(plain(timeline[0].vars), [{ name: "Locals", children: [{ name: "LV_A", type: "I", value: "1" }] },
    { name: "SY", children: [{ name: "SY-SUBRC", type: "I", value: "4" }, { name: "SY-TABIX", type: "I", value: "1" }] }], "the step's SY, without the other names it read");
  assert.equal(asked.length, 0, "what the step brought is not asked for again");
  timeline.push({ cur: { owner: "ZCL_B", name: "GO" }, stack: [1, 2] });
  await snapshot(null, scopes("2"), null);
  assert.deepEqual(plain(asked), [["vars", { names: ["SY-SUBRC", "SY-TABIX"] }]], "a host that brings no SY with the step: read by name");
  assert.deepEqual(plain(timeline[1].vars[1]), { name: "SY", children: [{ name: "SY-SUBRC", type: "I", value: "0" }] }, "only the field that changed, in another routine too");
  timeline.push({ cur: { owner: "ZCL_B", name: "GO" }, stack: [1, 2] }); failing = true;
  await snapshot(null, scopes("3"), null);
  assert.deepEqual([timeline[2].syError, plain(timeline[2].vars)], ["no answer", [{ name: "Locals", children: [{ name: "LV_A", type: "I", value: "3" }] }]], "SY not read is said; the scopes stay");
});

test("a recording run that goes on past the program's end into SAP's code lets the program go; into other Z code it stands", () => {
  const sent = [];
  const context = vm.createContext({ s: { home: { ZREP: true } }, picture: null, failed: e => { throw e; },
    debug: (command, args) => { sent.push([command, args]); return Promise.resolve({}); } });
  vm.runInContext(line("customer") + part("  function away(p){", "  /* On from a stop"), context);
  const at = (...programs) => ({ stopped: { at: programs[0] + ":1", frames: programs.map(program => ({ program })) } });
  const leftHome = vm.runInContext("leftHome", context), away = vm.runInContext("away", context);
  assert.deepEqual([leftHome(at("ZREP")), leftHome(at("SAPLSTR4", "RSABAPPROGRAM")), leftHome(at("ZOTHER", "SAPMS38M")), away(at("ZOTHER", "SAPMS38M"))],
    [false, true, false, true], "SA38's code after the report is left; a SUBMITted Z program is away, not left");
  vm.runInContext("letGo", context)(at("SAPLSTR4", "RSABAPPROGRAM"));
  assert.deepEqual(JSON.parse(JSON.stringify([sent, context.s.left, context.picture.stopped])), [[["step", { kind: "continue" }]], "SAPLSTR4:1", null], "F8, and the run ends with the program no longer stopped");
});

test("the stats line gives the average steps per second", () => {
  const out = {};
  const context = vm.createContext({ $: () => out, picture: { stopped: { frames: [1, 2, 3, 4] } }, lastStats: null,
    Date: { now: () => 25600 } });
  vm.runInContext(part("function spent(s,name,t0){", "function runVisual(){"), context);
  vm.runInContext("drawStats({steps:36,predicted:0,t0:0})", context);
  assert.match(out.textContent, /^36 steps · depth 4 · 25\.6 s · 1\.4 steps\/s on average/);
  assert.doesNotMatch(out.textContent, /ms per step/, "no breakdown without stage times");
  vm.runInContext("drawStats({steps:10,predicted:0,t0:25600-6500,ms:{sap:1000,host:500,picture:2000,map:400,plan:100}})", context);
  assert.match(out.textContent, / · ms per step: SAP 100, stack\/host 50, picture 200, rest 300$/);
  vm.runInContext("drawStats({steps:0,predicted:0,t0:25600})", context);
  assert.doesNotMatch(out.textContent, /steps\/s/, "no rate before a step or a second has passed");
});

test("a stop of the record on a statement of the slice marks its class and routine, whatever the reading", () => {
  const points = new Set(["ZVERTEX_DEBUG_LAB:10", "ZCL_MOD_FUEL:15"]);
  const context = vm.createContext({ inSlice: (owner, line) => points.has(String(owner).toUpperCase() + ":" + line),
    flow: { timeline: [
      { stack: [{ program: "ZVERTEX_DEBUG_LAB", line: 10 }], cur: { owner: "ZVERTEX_DEBUG_LAB" } },
      { stack: [{ program: "ZCL_MOD_FUEL=====CP", line: 17 }], cur: { owner: "ZCL_MOD_FUEL" } },
      { stack: [{ program: "ZCL_MOD_FUEL=====CP", line: 15 }], cur: { owner: "ZCL_MOD_FUEL" } },
      { stack: [] }] } });
  vm.runInContext(part("function sliceStops(", "function sharedFlowGraph(mode){"), context);
  assert.deepEqual(Object.keys(vm.runInContext("sliceStops()", context)), ["0", "2"]);
});

test("a source link of the diagram moves the editor when docked, and the window's own pane otherwise", () => {
  const run = docked => {
    let listener; const revealed = [], shown = [];
    const context = vm.createContext({ failed() {}, window: {}, focusedRoutine: "", sdeReveal: frame => revealed.push(frame),
      show: (...args) => { shown.push(args); return Promise.resolve(); },
      document: { addEventListener: (type, fn) => { if (type === "click") { listener = fn; } },
        body: { classList: { contains: name => docked && name === "vertex-docked-debug" } } } });
    vm.runInContext(part('document.addEventListener("click",function(e){', "/* Depth, Collapse all"), context);
    const button = { getAttribute: name => ({ "data-source": "/sap/bc/adt/oo/classes/zcl_price_road/source/main", "data-line": "17" })[name] };
    listener({ target: { closest: () => button }, preventDefault() {}, stopPropagation() {} });
    return { revealed, shown };
  };
  const docked = run(true);
  assert.deepEqual(JSON.parse(JSON.stringify(docked.revealed)), [{ url: "/sap/bc/adt/oo/classes/zcl_price_road/source/main", line: 17 }]);
  assert.equal(docked.shown.length, 0);
  const standing = run(false);
  assert.equal(standing.revealed.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(standing.shown)), [["/sap/bc/adt/oo/classes/zcl_price_road/source/main", "", 17]]);
});

test("a statement that only closes a block is not a step of the diagram", () => {
  const lists = { list: [{ line: 3, kw: "METHOD" }, { line: 4, kw: "SELECT" }, { line: 9, kw: "ENDSELECT" }, { line: 17, kw: "ENDMETHOD" },
    { line: 20, kw: "END-OF-SELECTION" }, { line: 21, kw: "COMPUTE" }] };
  const context = vm.createContext({ maps: { PROG: {} }, listFor: () => lists.list });
  vm.runInContext(part("var ENDING=", "function stepFlow(){"), context);
  const closes = line => vm.runInContext("closesBlock({program:'PROG',line:" + line + "},'/u')", context);
  assert.equal(closes(9), true, "ENDSELECT");
  assert.equal(closes(17), true, "ENDMETHOD");
  assert.equal(closes(4), false, "SELECT is a statement");
  assert.equal(closes(20), false, "END-OF-SELECTION is an event, not a closing statement");
  assert.equal(closes(21), false);
  assert.equal(closes(99), false, "a line the map does not know stays");
  assert.equal(vm.runInContext("closesBlock({program:'OTHER',line:9},'/u')", context), false, "with no map nothing says what it is");
});

test("choosing a value asks for its slice at once, so Full marks it before BSE is ever pressed", () => {
  const asked = [];
  const context = vm.createContext({ chosenValue: null, followed: [], flowByValue: {}, staticFlow: null, slicePoints: "old", sliceAsked: "old", sliceFor: "old",
    drawChosen() {}, drawVars() {}, paneOn: () => false, flow: {}, sdeOrigin() {}, notice() {}, picture: { breakpoints: [] }, norm: value => value,
    fetchSlice: () => { asked.push(context.chosenValue && context.chosenValue.name); return Promise.resolve(); } });
  vm.runInContext(part("var TWO_POINTS=", "/* The places the analysis says the chosen value can be changed"), context);
  vm.runInContext('chooseValue("ls_result-amount")', context);
  assert.deepEqual(asked, ["LS_RESULT-AMOUNT"]);
  assert.equal(context.slicePoints, null, "a new value drops the old slice");
  vm.runInContext('chooseValue("")', context);
  assert.deepEqual(asked, ["LS_RESULT-AMOUNT"], "following nothing asks for nothing");
});

test("a line of several statements shows the one that does something when the run cannot say which", () => {
  const context = vm.createContext({});
  vm.runInContext(part("var STRUCTURAL=", "/* An inline declaration is noise in a flow"), context);
  const nth = (text, ord) => vm.runInContext("nthStatement(" + JSON.stringify(text) + "," + ord + ")", context);
  const line = "METHOD create. ro_strategy = NEW zcl_price_road( ). ENDMETHOD.";
  assert.equal(nth(line, 0), "ro_strategy = NEW zcl_price_road( ).", "METHOD is never stopped on, ENDMETHOD is not a step");
  assert.equal(nth(line, 2), "ENDMETHOD.", "a statement the run did name is shown as it is");
  assert.equal(nth("IF a = 'x.y'. b = 1. ENDIF.", 0), "IF a = 'x.y'.", "a period inside a literal ends nothing");
  assert.equal(nth("IF a = 'x.y'. b = 1. ENDIF.", 1), "b = 1.");
  assert.equal(nth("lo_log->add( iv_step = 'a' iv_text = 'b' ).", 0), "lo_log->add( iv_step = 'a' iv_text = 'b' ).");
  assert.equal(nth("DATA: a TYPE i, b TYPE i.", 0), "DATA: a TYPE i, b TYPE i.", "a chained statement is one");
  assert.equal(nth("ENDMETHOD.", 0), "ENDMETHOD.", "nothing else to show");
  assert.equal(nth("cs_context-fuel_amount = x. cs_context-amount = y.", 0), "cs_context-fuel_amount = x.");
});

test("the diagram of a record draws the branch the run went through, and only that one", () => {
  const frame = line => ({ program: "ZCL_CALC_FACADE===CP", include: "ZCL_CALC_FACADE===CM001", unit: "MODIFIER_FOR", line, url: "/u" });
  const stop = line => ({ cur: { name: "MODIFIER_FOR", owner: "ZCL_CALC_FACADE" }, at: { url: "/u", line, ord: 0 }, stack: [frame(line)] });
  // 7 CASE, 8 WHEN fuel, 9 its statement, 10 WHEN customs, 11 its statement. The run stopped on 7 and 9, never on a WHEN.
  const context = vm.createContext({ flow: { timeline: [stop(7), stop(9), stop(7), stop(9)] }, stepIndex: null,
    closesBlock: () => false, stepText: f => "text" + f.line,
    shapeIn: () => ({ parent: { 7: null, 8: 7, 9: 8, 10: 7, 11: 10 } }) });
  vm.runInContext(line("poolName") + line("recordedUnitKey") + part("function stepKey(t)", "/* The blocks a statement of a routine stands in") + part("function stepFlow(){", "/* The running block, green"), context);
  const S = vm.runInContext("stepFlow()", context);
  const key = line => "ZCL_CALC_FACADE=>MODIFIER_FOR|ZCL_CALC_FACADE===CM001:" + line;
  assert.ok(S.nodes[key(7)] && S.nodes[key(9)], "the statements the run stopped on");
  assert.ok(S.nodes[key(8)], "the WHEN the run went through, which was never stopped on");
  assert.equal(S.nodes[key(8)].branch, true);
  assert.equal(S.nodes[key(10)], undefined, "the WHEN it did not take");
  assert.equal(S.nodes[key(11)], undefined);
  const edge = (from, to) => Object.keys(S.edges).some(k => S.edges[k].from === from && S.edges[k].to === to);
  assert.ok(edge(key(7), key(8)) && edge(key(8), key(9)), "CASE > WHEN > statement");
});

test("SAP detailed diagram draws one entry path per node despite repeated calls", () => {
  const context = vm.createContext({});
  vm.runInContext(part("function firstPathEdges(edges){", "function sharedFlowGraph(mode){"), context);
  const edges = [{ from: "root", to: "caller" }, { from: "caller", to: "method" },
    { from: "other", to: "method" }, { from: "method", to: "statement" }];
  const shown = vm.runInContext("firstPathEdges(__edges)", Object.assign(context, { __edges: edges }));
  assert.deepEqual(shown, [edges[0], edges[1], edges[3]]);
});

test("SAP statement diagram starts at the ABAP report and normalizes class pool names", () => {
  const report = { program: "ZREPORT", include: "ZREPORT", unit: "START-OF-SELECTION", line: 12 };
  const method = { program: "ZCL_CALC_FACADE===CP", include: "ZCL_CALC_FACADE===CM001", unit: "RUN", line: 21 };
  const launcher = { program: "SAPMSSY0", include: "SAPMSSY0", unit: "START", line: 1 };
  const context = vm.createContext({ INITIAL: { name: "ZREPORT", type: "PROG" },
    poolName: name => String(name).replace(/=+C[PIOU]$/i, ""),
    flow: { timeline: [{ cur: { owner: "ZCL_CALC_FACADE", name: "ZCL_CALC_FACADE=>RUN" },
      at: { url: "/source", line: 21 }, stack: [method, report, launcher] }] },
    stepIndex: null, stepKey: () => "ZCL_CALC_FACADE:21", closesBlock: () => false,
    stepText: () => "WRITE result.", shapeIn: () => null });
  vm.runInContext(part("function callerFrames(frames){", "function shownDepth(frames){") +
    part("function recordedUnitKey(owner,unit){", "/* The running block, green"), context);
  const graph = vm.runInContext("stepFlow()", context);
  assert.equal(graph.entry, "m|ZREPORT=>START-OF-SELECTION");
  assert.ok(graph.nodes["m|ZCL_CALC_FACADE=>RUN"]);
  assert.equal(Object.keys(graph.nodes).some(key => /SAPMSSY0|===CP/.test(key)), false);
});

test("SAP method diagram omits the launcher and uses ABAP class names", () => {
  const report = { program: "ZREPORT", unit: "START-OF-SELECTION", line: 12 };
  const method = { program: "ZCL_CALC_FACADE===CP", unit: "RUN", line: 21 };
  const launcher = { program: "SAPMSSY0", unit: "START", line: 1 };
  const context = vm.createContext({ INITIAL: { name: "ZREPORT", type: "PROG" },
    poolName: name => String(name).replace(/=+C[PIOU]$/i, ""),
    flow: { timeline: [{ cur: { owner: "ZCL_CALC_FACADE", name: "ZCL_CALC_FACADE=>RUN" },
      at: { url: "/source", line: 21 }, stack: [method, report, launcher] }] } });
  vm.runInContext(part("function callerFrames(frames){", "function shownDepth(frames){") +
    part("function recordedUnitKey(owner,unit){", "function stepFlow(){") +
    part("function callGraph(byOwner){", "/* Where the chosen value changed"), context);
  const graph = vm.runInContext("callGraph(false)", context);
  assert.equal(graph.entry, "m|ZREPORT=>START-OF-SELECTION");
  assert.ok(graph.nodes["m|ZCL_CALC_FACADE=>RUN"]);
  assert.equal(Object.keys(graph.nodes).some(key => /SAPMSSY0|===CP/.test(key)), false);
});

test("class flow keeps a callee named by its frame when source inference names the caller", () => {
  const context = vm.createContext({ INITIAL: { local: true }, callerFrames: () => 0,
    poolName: name => String(name).replace(/=+C[PIOU]$/i, ""),
    flow: { timeline: [{ cur: { owner: "ZCL_CALC_FACADE", name: "ZCL_CALC_FACADE=>RUN" },
      at: { url: "/log", line: 13 }, stack: [
        { program: "ZCL_CALC_LOG===CP", unit: "ADD", line: 13 },
        { program: "ZCL_CALC_FACADE===CP", unit: "RUN", line: 32 },
        { program: "ZVERTEX_DEBUG_LAB", unit: "START-OF-SELECTION", line: 16 }
      ] }] } });
  vm.runInContext(part("function callGraph(byOwner){", "/* Where the chosen value changed"), context);
  const graph = vm.runInContext("callGraph(true)", context);
  assert.ok(graph.nodes.ZCL_CALC_LOG);
  assert.ok(graph.edges["ZCL_CALC_FACADE>ZCL_CALC_LOG"]);
});

test("SAP statements share their method frame, including interface method names", () => {
  const context = vm.createContext({ INITIAL: { local: false }, flow: { timeline: [] },
    poolName: name => String(name).replace(/=+C[PIOU]$/i, ""),
    stepFlow: () => ({ order: ["method", "statement"], nodes: {
      method: { text: "ZCL_MOD_HAZARD=>ZIF_CALC_MODIFIER~APPLY", type: "unit", owner: "ZCL_MOD_HAZARD",
        unit: "ZIF_CALC_MODIFIER~APPLY", line: 5 },
      statement: { text: "cs_context-amount = 5.", type: "statement", owner: "ZCL_MOD_HAZARD",
        unit: "ZCL_MOD_HAZARD=>ZIF_CALC_MODIFIER~APPLY", line: 21 }
    }, edges: { link: { from: "method", to: "statement", label: "21" } }, eorder: ["link"], entry: "method" }),
    valueTrail: () => ({}), sliceStops: () => ({}), sliceAt: () => null, sharedIds: null, sharedNodes: null });
  vm.runInContext(part("function recordedUnitKey(owner,unit){", "function stepFlow(){") +
    part("function firstPathEdges(edges){", "function loadControls(){"), context);
  const nodes = vm.runInContext("sharedFlowGraph('steps').bseFlow.nodes", context);
  assert.equal(nodes[0].group, nodes[1].group);
  assert.equal(nodes[0].group, "m|ZCL_MOD_HAZARD=>ZIF_CALC_MODIFIER~APPLY");
});

test("SAP diagram has one method entry and ordered statements without changing the tree", () => {
  const context = vm.createContext({ INITIAL: { local: false }, flow: { timeline: [] },
    poolName: name => name,
    stepFlow: () => ({ order: ["method", "late", "early"], nodes: {
      method: { text: "ZCL_X=>RUN", type: "unit", owner: "ZCL_X", unit: "RUN", line: 1 },
      late: { text: "line 11", type: "statement", owner: "ZCL_X", unit: "RUN", line: 11 },
      early: { text: "line 7", type: "statement", owner: "ZCL_X", unit: "RUN", line: 7 }
    }, edges: { a: { from: "method", to: "late" }, b: { from: "method", to: "early" } }, eorder: ["a", "b"], entry: "method" }),
    valueTrail: () => ({}), sliceStops: () => ({}), sliceAt: () => null, sharedIds: null, sharedNodes: null });
  vm.runInContext(part("function recordedUnitKey(owner,unit){", "function stepFlow(){") +
    part("function firstPathEdges(edges){", "function loadControls(){"), context);
  const graph = vm.runInContext("sharedFlowGraph('steps').bseFlow", context);
  const statementEdges = graph.diagramEdges.filter(edge => graph.nodes.find(node => node.id === edge.to)?.type === "operation");
  assert.equal(statementEdges.length, 2);
  const lines = statementEdges.map(edge => graph.nodes.find(node => node.id === edge.to).line);
  assert.deepEqual(Array.from(lines), [7, 11]);
  assert.equal(graph.edges.some(edge => graph.nodes.find(node => node.id === edge.from)?.type === "operation"), false);
});

test("SAP statement diagram keeps statements as siblings in first observed order", () => {
  const stop = line => ({ cur: { owner: "ZCL_CALC", name: "ZCL_CALC=>RUN" },
    at: { url: "/source", line }, stack: [{ program: "ZCL_CALC===CP", include: "ZCL_CALC===CM001", unit: "RUN", line }] });
  const context = vm.createContext({ INITIAL: { local: false }, flow: { timeline: [stop(7), stop(11), stop(7)] },
    poolName: name => String(name).replace(/=+C[PIOU]$/i, ""), callerFrames: () => 0,
    stepKey: t => "step:" + t.at.line, closesBlock: () => false,
    stepText: f => "line " + f.line, shapeIn: () => null, stepIndex: null });
  vm.runInContext(part("function recordedUnitKey(owner,unit){", "/* The running block, green"), context);
  const graph = vm.runInContext("stepFlow()", context);
  assert.ok(graph.edges["m|ZCL_CALC=>RUN>step:7"]);
  assert.ok(graph.edges["m|ZCL_CALC=>RUN>step:11"]);
  assert.equal(graph.edges["step:7>step:11"], undefined);
  assert.deepEqual(Array.from(graph.order).filter(k => k.startsWith("step:")), ["step:7", "step:11"]);
  assert.equal(graph.nodes["step:7"].count, 2);
  context.INITIAL.local = true;
  const localGraph = vm.runInContext("stepFlow()", context);
  assert.ok(localGraph.edges["m|ZCL_CALC=>RUN>step:11"], "transpiler keeps its existing layout");
  assert.equal(localGraph.edges["m|ZCL_CALC=>RUN>step:7"].count, 2);
});

test("SAP and transpiler detailed calls leave the calling statement, not the method header", () => {
  const caller = { program: "ZCL_A", include: "ZCL_A", unit: "RUN", line: 11, url: "/a" };
  const callee = { program: "ZCL_B", include: "ZCL_B", unit: "WORK", line: 7, url: "/b" };
  const stop = (frame, stack) => ({ cur: { owner: frame.program, name: frame.unit },
    at: { url: frame.url, line: frame.line }, stack });
  const context = vm.createContext({ INITIAL: { local: false }, flow: { timeline: [stop(caller, [caller]), stop(callee, [callee, caller])] },
    poolName: name => name, callerFrames: () => 0, stepKey: t => "step:" + t.cur.owner + ":" + t.at.line,
    closesBlock: () => false, stepText: f => "line " + f.line, shapeIn: () => null, stepIndex: null });
  vm.runInContext(part("function recordedUnitKey(owner,unit){", "/* The running block, green"), context);
  const graph = vm.runInContext("stepFlow()", context);
  assert.ok(graph.edges["step:ZCL_A:11>m|ZCL_B=>WORK"]);
  assert.equal(graph.edges["m|ZCL_A=>RUN>m|ZCL_B=>WORK"], undefined);
  context.INITIAL.local = true;
  const localGraph = vm.runInContext("stepFlow()", context);
  assert.ok(localGraph.edges["step:ZCL_A:11>m|ZCL_B=>WORK"]);
  assert.equal(localGraph.edges["m|ZCL_A=>RUN>m|ZCL_B=>WORK"], undefined);
});

test("at the level of classes and of methods, what holds a statement of the slice is marked, and logging is not", () => {
  const slice = new Set(["ZVERTEX_DEBUG_LAB:15", "ZCL_CALC_FACADE:28", "ZCL_MOD_FUEL:21"]);
  const stop = (owner, name, line, depth) => ({ cur: { owner, name }, at: { url: "/u/" + owner, line },
    stack: Array.from({ length: depth }, () => ({ program: owner, unit: name, line })) });
  const timeline = [
    stop("ZVERTEX_DEBUG_LAB", "ZVERTEX_DEBUG_LAB=>EVENT START-OF-SELECTION", 15, 1),
    stop("ZCL_CALC_FACADE", "ZCL_CALC_FACADE=>RUN", 28, 2),
    stop("ZCL_MOD_FUEL", "ZCL_MOD_FUEL=>ZIF_CALC_MODIFIER~APPLY", 21, 3),
    stop("ZCL_CALC_LOG", "ZCL_CALC_LOG=>ADD", 7, 4),
    stop("ZCL_MOD_FUEL", "ZCL_MOD_FUEL=>ZIF_CALC_MODIFIER~NAME", 25, 4)];
  const context = vm.createContext({ flow: { timeline }, chosenValue: { name: "LS_RESULT-AMOUNT" }, sharedIds: null, stepIndex: null,
    valueTrail: () => ({ why: "no values in this record" }), stepKey: () => "", stepFlow: () => { throw new Error("not the steps reading"); },
    sliceAt: (owner, line) => slice.has(String(owner).toUpperCase() + ":" + line) ? { text: "x" } : null,
    inSlice: (owner, line) => slice.has(String(owner).toUpperCase() + ":" + line) });
  vm.runInContext(line("poolName") + line("recordedUnitKey") + part("function callGraph(byOwner){", "/* Where the chosen value changed, from the record alone.")
    + part("/* The stops of the record at a statement the slice names", "function loadControls(){"), context);
  const graph = mode => vm.runInContext("sharedFlowGraph(" + JSON.stringify(mode) + ")", context).bseFlow.nodes;
  const green = mode => Array.from(graph(mode)).filter(node => node.bse).map(node => node.key).sort();
  assert.deepEqual(green("classes"), ["ZCL_CALC_FACADE", "ZCL_MOD_FUEL", "ZVERTEX_DEBUG_LAB"], "ZCL_CALC_LOG has nothing of the slice in it");
  assert.deepEqual(green("methods"), ["m|ZCL_CALC_FACADE=>RUN", "m|ZCL_MOD_FUEL=>ZIF_CALC_MODIFIER~APPLY", "m|ZVERTEX_DEBUG_LAB=>EVENT START-OF-SELECTION"],
    "~NAME of the same class and ADD of the log are not marked");
});

test("the analysis starts from the object's own frame, not from the frame the run is in", () => {
  const frame = (program, line) => ({ program, line });
  const run = (frames, object, placed) => {
    const context = vm.createContext({ object, maps: { PROG: {} }, currentFrame: () => frames[0],
      picture: { stopped: { frames } }, placeOf: (f) => placed(f), replayAt: null });
    vm.runInContext(part("function originLine(){", "function fetchSlice(){"), context);
    return () => vm.runInContext("originLine()", context);
  };
  const lab = { name: "ZVERTEX_DEBUG_LAB", type: "PROG" };
  // Standing in the program itself: its own line.
  assert.equal(run([frame("ZVERTEX_DEBUG_LAB", 16)], lab, () => null)(), 16);
  // Inside a called method: the program's frame is on its call; the value is looked for from the next statement.
  const inside = [frame("ZCL_CALC_DATA_PROVIDER=====CP", 7), frame("ZCL_CALC_FACADE===========CP", 20), frame("ZVERTEX_DEBUG_LAB", 15)];
  assert.equal(run(inside, lab, f => f.line === 15 ? { next: { line: 16 } } : null)(), 16);
  // No map for it: the call's own line.
  assert.equal(run(inside, lab, () => null)(), 15);
  // The program is not on the stack: the current frame's line is only a hint, the host starts from the last use.
  assert.equal(run([frame("ZCL_OTHER=====CP", 3)], lab, () => null)(), 3);
});

test("the chip says what the analysis found and how much of it the record reached", () => {
  const context = vm.createContext({ chosenValue: { name: "X" }, slicePoints: null, sliceAsked: null, flow: { timeline: [] },
    sliceStops: () => ({ 3: true, 7: true }) });
  vm.runInContext(part("function sliceSummary(){", "function drawChosen(){"), context);
  const say = () => vm.runInContext("sliceSummary()", context);
  assert.equal(say(), "", "nothing asked yet");
  context.sliceAsked = {};
  assert.equal(say(), " · analysing…");
  context.slicePoints = { "A:1": {}, "B:2": {}, "C:3": {} };
  assert.equal(say(), " · 3 places", "no record yet");
  context.flow.timeline = new Array(10).fill({});
  assert.equal(say(), " · 3 places · 2 of 10 stops on them");
  context.slicePoints = { "A:1": {} };
  assert.equal(say(), " · 1 place · 2 of 10 stops on them");
  context.chosenValue = null;
  assert.equal(say(), "");
});

test("a new run keeps the analysis the user already waited for, and asks again only for an empty one", () => {
  const asked = [];
  const make = slicePoints => {
    const context = vm.createContext({ maps: { a: 1 }, lists: { a: 1 }, methodsAt: { a: 1 }, slicePoints, sliceAsked: slicePoints ? {} : null, sliceFor: "X",
      chosenValue: { name: "X" }, sdeOrigin() {}, notice() {},
      fetchSlice: () => { asked.push(context.slicePoints === null); return Promise.resolve(); } });
    vm.runInContext(part("function fresh(){", "/* The record as statements").split("/* The record as statements")[0], context);
    return context;
  };
  const kept = make({ "A:1": {} });
  vm.runInContext("fresh()", kept);
  assert.notEqual(kept.slicePoints, null, "the slice read before the run is still there");
  const empty = make({});
  vm.runInContext("fresh()", empty);
  assert.equal(empty.slicePoints, null, "an empty answer is dropped");
  assert.equal(asked.at(-1), true, "and asked for again");
});

test("what leads to a statement of the slice is part of the slice; what leads nowhere is not", () => {
  const frame = (line, depth) => ({ program: "ZCL_CALC_FACADE===CP", include: "ZCL_CALC_FACADE===CM001", unit: "MODIFIER_FOR", line, url: "/u" });
  const stop = line => ({ cur: { name: "ZCL_CALC_FACADE=>MODIFIER_FOR", owner: "ZCL_CALC_FACADE" }, at: { url: "/u", line, ord: 0 }, stack: [frame(line)] });
  // 7 CASE; 8 WHEN fuel, 9 its statement (in the slice); 10 WHEN tax, 11 its statement (not in the slice); 12 a log call.
  const slice = new Set(["ZCL_CALC_FACADE:9"]);
  const context = vm.createContext({ flow: { timeline: [stop(7), stop(9), stop(11), stop(12)] }, INITIAL: {}, stepIndex: null, chosenValue: { name: "X" }, sharedIds: null,
    closesBlock: () => false, stepText: f => "text" + f.line, valueTrail: () => ({ why: "no values" }),
    shapeIn: () => ({ parent: { 7: null, 8: 7, 9: 8, 10: 7, 11: 10, 12: 7 } }),
    sliceAt: (owner, line) => slice.has(String(owner).toUpperCase() + ":" + line) ? { text: "text" + line } : null,
    inSlice: (owner, line) => slice.has(String(owner).toUpperCase() + ":" + line) });
  vm.runInContext(part("function callerFrames(", "function shownDepth(") + line("poolName") + line("recordedUnitKey") + part("function stepKey(t)", "/* The blocks a statement of a routine stands in") + part("function stepFlow(){", "/* The running block, green")
    + part("/* The stops of the record at a statement the slice names", "function loadControls(){"), context);
  const nodes = vm.runInContext("sharedFlowGraph('steps')", context).bseFlow.nodes;
  const green = Array.from(nodes).filter(n => n.bse).map(n => n.line === undefined ? n.text : n.line).sort((a, b) => a - b);
  assert.ok(green.includes(9), "the statement of the slice");
  assert.ok(green.includes(8), "the WHEN the run went through to it");
  assert.ok(green.includes(7), "the CASE around it");
  assert.ok(!green.includes(10) && !green.includes(11), "the other WHEN and its statement lead nowhere");
  assert.ok(!green.includes(12), "a statement beside it that is not in the slice");
});

test("the analysis answers on a channel of its own, by number, in whatever order", async () => {
  const sent = [];
  const context = vm.createContext({ Object, Promise, $: () => ({}), sdeOrigin: request => sent.push(request) });
  vm.runInContext(part("var originWaiting={}", "function ask(send,raw){"), context);
  const first = vm.runInContext("askOrigin({variable:'A'})", context);
  const second = vm.runInContext("askOrigin({variable:'B'})", context);
  assert.deepEqual(sent.map(request => request.id), [1, 2], "each request carries its number");
  // The second answers first, the first with an error: neither is taken for the other.
  vm.runInContext('sdeOriginReady(JSON.stringify({id:2,answer:{points:["b"]}}))', context);
  vm.runInContext('sdeOriginReady(JSON.stringify({id:1,error:"SAP is busy"}))', context);
  assert.deepEqual(JSON.parse(JSON.stringify(await second)), { points: ["b"] });
  await assert.rejects(first, /SAP is busy/);
  vm.runInContext('sdeOriginReady(JSON.stringify({id:99,answer:{}}))', context);   // a stray answer is ignored
});

test("every button, Run in SAP and the toggles included, has the one shared look and hover", () => {
  const controls = require("fs").readFileSync(require("path").join(__dirname, "..", "..", "org.vertex.abap.ui", "resources", "vertex-controls.css"), "utf8");
  assert.doesNotMatch(page, /#run\{background|#run:hover|#terminate,#stop|bpact:hover/, "no button of the debugger keeps a look of its own");
  const hover = controls.match(/button:hover:not\(:disabled\) \{[^}]*\}/)[0];
  assert.match(hover, /background-color:[^;]*var\(--vscode-focusBorder[^;]*!important/, "the hover wins over a view's own rule, a toggle's included");
  assert.doesNotMatch(hover, /:\s*#[0-9a-f]{3,6}\s*!important/i, "and follows the theme");
});

test("the </> of a node in the diagram opens its source: the editor when docked", () => {
  const revealed = [], shown = [];
  const context = vm.createContext({ failed() {}, window: {}, focusedRoutine: "", sdeReveal: frame => revealed.push(frame),
    show: (...args) => { shown.push(args); return Promise.resolve(); },
    document: { addEventListener() {}, body: { classList: { contains: name => name === "vertex-docked-debug" } } } });
  vm.runInContext(part('document.addEventListener("click",function(e){', "/* Depth, Collapse all"), context);
  vm.runInContext("sharedNodes=[{id:'f3',source:'/sap/bc/adt/oo/classes/zcl_mod_fuel/source/main',line:21},{id:'f4',line:5}]", context);
  context.window.bseMermaidOpen("f3");
  assert.deepEqual(JSON.parse(JSON.stringify(revealed)), [{ url: "/sap/bc/adt/oo/classes/zcl_mod_fuel/source/main", line: 21 }]);
  context.window.bseMermaidOpen("f4");   // no place of its own
  context.window.bseMermaidOpen("nope");  // not a node
  assert.equal(revealed.length, 1);
  assert.equal(shown.length, 0);
});

test("the names of the page's global regular expressions are not declared twice", () => {
  const names = (page.match(/^var ([A-Z]+)=\//gm) || []).concat(page.match(/^ {4}([A-Z]+)=\//gm) || []);
  const seen = new Set();
  for (const name of names.map(n => n.replace(/^var |=\/$|^ +/g, ""))) { assert.ok(!seen.has(name), name + " is declared twice"); seen.add(name); }
});

test("Analyze flow path: from a point in a program or a class to the next checked point the flow meets, wherever it is, else to the end", async () => {
  const busy = new Set(), noticeBox = { classList: { add: n => busy.add(n), remove: n => busy.delete(n) } };
  const context = vm.createContext({ $: id => id === "notice" ? noticeBox : null, window: { vertexFlowGraph: flowGraph }, chosenValue: null, sdeOrigin: () => {}, notice: text => { context.said = text; }, drawBreakpoints: () => {}, bpPaths: {},
    setPane: (id, on) => { context.opened = id; }, showFlow: () => { context.shown = true; }, staticFlow: null, paneOn: () => false, drawVars: () => {},
    autoVariables: () => {}, pointFocus: null, publishDebugContext: () => {}, flowByValue: {},
    picture: { breakpoints: [{ id: "1", name: "ZREP", objectType: "PROG", line: 10, active: true }, { id: "2", name: "ZREP", objectType: "PROG", line: 16, active: false },
      { id: "3", name: "ZCL_X", objectType: "CLAS", line: 31, active: true }] },
    loadFlowGraph: () => Promise.resolve(), askOrigin: request => { context.asked = request; return Promise.resolve(context.answer); } });
  const arrow = String.fromCharCode(0x2192), row = (name, type, line, text, scope) => ({ name, type, line, aceLine: line, text, scope, source: "s:" + name, location: scope.replace(arrow, "->"), included: false });
  context.answer = { formula: { nodes: [], edges: [], maxLevel: 0 }, panes: { formula: "", expression: "" }, flow: [row("ZREP", "PROG", 10, "DATA(a) = 1.", "ZREP" + arrow + "START-OF-SELECTION"), row("ZREP", "PROG", 15, "lo->run( ).", "ZREP" + arrow + "START-OF-SELECTION"),
      row("ZREP", "PROG", 16, "WRITE a.", "ZREP" + arrow + "START-OF-SELECTION"),
      row("ZCL_X", "CLAS", 30, "x = 1.", "ZCL_X" + arrow + "RUN"), row("ZCL_X", "CLAS", 31, "y = 2.", "ZCL_X" + arrow + "RUN"), row("ZCL_X", "CLAS", 32, "z = 3.", "ZCL_X" + arrow + "RUN")],
    sites: [{ name: "ZREP", line: 15, callees: ["ZCL_X" + arrow + "RUN"] }] };
  // staticFlowGraph and pathUrl are the page's own
  vm.runInContext(part("function staticFlowGraph(mode,quiet){", "function sharedFlowGraph(mode){"), context);
  vm.runInContext(part("function pathUrl(w,b){", "function drawBreakpoints(){"), context);
  const run = b => vm.runInContext("analyzePath(" + JSON.stringify(b) + ")", context);
  // The logo turns while an analysis runs, whichever way it was started, and stops when it settles.
  const turning = run({ id: "1", name: "ZREP", objectType: "PROG", line: 10, url: "u" });
  assert.equal(busy.has("busy"), true, "turning while it runs");
  await turning.catch(() => {});
  assert.equal(busy.has("busy"), false, "stopped once it settled");
  const bp = { id: "1", name: "ZREP", objectType: "PROG", line: 10, url: "u" };
  await assert.rejects(run({ ...bp, objectType: "FUNC" }), /program, an include or a class/);
  context.picture.breakpoints = context.picture.breakpoints.filter(p => p.id === "1");
  await run(bp);
  assert.equal(vm.runInContext("staticFlow.stopAt", context), null, "one point: the path runs to the end of the flow");
  assert.equal(vm.runInContext("bpPaths['1'].to", context), "the end of the flow");
  context.picture.breakpoints.push({ id: "2", name: "ZREP", objectType: "PROG", line: 16, active: false });
  await run(bp);
  assert.equal(vm.runInContext("staticFlow.stopAt", context), null, "an unchecked point does not end the path");
  context.picture.breakpoints.push({ id: "3", name: "ZCL_X", objectType: "CLAS", line: 31, active: true });
  await run(bp);
  assert.deepEqual([context.asked.from, context.asked.to, context.asked.variable, context.asked.object_name], [10, undefined, "", "ZREP"], "asked from the point, with no end of its own");
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("staticFlow.stopAt", context))), { name: "ZCL_X", line: 31 }, "the end is the point below the stack, met in the routine the flow calls");
  assert.equal(vm.runInContext("bpPaths['1'].count", context), 4, "10, the call at 15, and 30 and 31 of the routine it calls - 31 the last drawn");
  assert.equal(context.opened, "flowpane");
  // a start in a class: asked as a class
  await run({ id: "3", name: "ZCL_X", objectType: "CLAS", line: 31, url: "u" }).catch(error => { context.failed = error.message; });
  assert.equal(context.asked.object_type, "CLAS", "a point in a class is a start too");
  // Analyze object: no breakpoint is needed, and those set do not cut the flow.
  await run({ id: "whole-object", whole: true, name: "ZREP", objectType: "PROG", line: 1, url: "u" });
  assert.deepEqual([context.asked.from, context.asked.whole], [1, true]);
  assert.equal(vm.runInContext("staticFlow.stopAt", context), null, "the checked point in ZCL_X does not end it");
});

test("the flow of the analysis is drawn as program, classes, routines and statements with blocks as parents", () => {
  const rows = [
    { name: "ZREP", type: "PROG", line: 10, text: "DATA(a) = 1.", scope: "ZREP→START-OF-SELECTION", included: false },
    { name: "ZCL_X", type: "CLAS", line: 5, text: "IF a = 1.", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_X", type: "CLAS", line: 6, text: "b = 2.", scope: "ZCL_X→RUN", included: true },
    { name: "ZCL_X", type: "CLAS", line: 7, text: "ELSE.", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_X", type: "CLAS", line: 8, text: "b = 3.", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_X", type: "CLAS", line: 9, text: "ENDIF.", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_X", type: "CLAS", line: 11, text: "c = 4.", scope: "ZCL_X→RUN", included: false, unplaced: true }];
  const context = vm.createContext({ window: { vertexFlowGraph: flowGraph }, staticFlow: { formula: { nodes: [], edges: [], maxLevel: 0 }, panes: { formula: "", expression: "" }, rows: rows.map(w => ({ ...w, aceLine: w.line, source: "s:" + w.name, location: w.scope.replace("→", "->") })), sites: [{ name: "ZREP", line: 10, callees: ["ZCL_X→RUN"] }], point: { url: "u", line: 10 }, name: "ZREP" }, sharedIds: null, sharedNodes: null,
    pathUrl: (w) => "/" + w.name, notice: text => { context.said = text; } });
  vm.runInContext(part("function staticFlowGraph(mode,quiet){", "function sharedFlowGraph(mode){"), context);
  const graph = mode => JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph(" + JSON.stringify(mode) + ")", context).bseFlow));
  const classes = graph("classes"), steps = graph("steps");
  assert.deepEqual(classes.nodes.map(n => n.type), ["program", "class"], "the program is the root, not a class box of its own");
  // Since 0.8.1 Statements groups each routine's operators inside its routine frame.
  assert.deepEqual(steps.nodes.filter(n => n.type === "method").map(n => n.location), ["ZREP→START-OF-SELECTION", "ZCL_X→RUN"], "one frame per routine");
  const byLine = line => steps.nodes.find(n => n.type === "operation" && n.line === line);
  const parentOf = node => steps.nodes.find(n => n.id === steps.edges.find(e => e.to === node.id).from);
  assert.equal(parentOf(byLine(6)).line, 5, "the body of IF is under the IF");
  assert.equal(parentOf(byLine(8)).line, 7, "the body of ELSE is under the ELSE");
  const frame = parentOf(byLine(11));
  assert.deepEqual([frame.type, frame.location], ["method", "ZCL_X→RUN"], "after ENDIF the next statement is the routine's again: in its frame");
  assert.equal(parentOf(frame).line, 10, "and the frame hangs under the call that entered it");
  // Since 0.8.3 a block is drawn whole: its ENDIF names the block it closes.
  assert.equal(byLine(9).closes, byLine(5).id, "ENDIF closes its IF");
  assert.deepEqual([byLine(6).bse, byLine(5).bse, byLine(11).bse], [true, true, false], "what leads to a statement of the slice is part of it");
  assert.deepEqual([byLine(6).source, byLine(6).line, byLine(6).aceLocation], ["origin:s:ZCL_X|ZCL_X->RUN", 6, "ZCL_X->RUN"], "a node opens by the analysis: its source, its line, its routine");
  assert.equal(byLine(10).source, "origin:s:ZREP|ZREP->START-OF-SELECTION", "a program statement the same");
  const methodNodes = JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph('methods')", context).bseFlow)).nodes;
  const head = methodNodes.find(n => n.type === "method" && n.location === "ZCL_X" + String.fromCharCode(0x2192) + "RUN");
  assert.deepEqual([head.line, head.aceLocation], [1, "ZCL_X->RUN"], "a routine opens its METHOD, not its first statement");
  assert.equal(steps.nodes.find(n => n.type === "method" && n.text === "START-OF-SELECTION").line, 10, "a program's event opens at its first statement");
  const classNodes = JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph('classes')", context).bseFlow)).nodes;
  assert.deepEqual([classNodes.find(n => n.text === "ZCL_X").line, classNodes.find(n => n.text === "ZCL_X").aceLocation], [1, "ZCL_X->RUN"], "a class opens the head of its first routine");
  assert.equal(steps.nodes[0].id, "bseroot");
});

test("a call draws the routine's statements under the calling statement, in the order of execution and one level deeper", () => {
  const rows = [
    { name: "ZREP", type: "PROG", line: 15, text: "DATA(r) = NEW zcl_x( )->run( ).", scope: "ZREP→START-OF-SELECTION", included: false },
    { name: "ZREP", type: "PROG", line: 16, text: "WRITE r.", scope: "ZREP→START-OF-SELECTION", included: false },
    { name: "ZCL_X", type: "CLAS", line: 30, text: "a = 1.", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_X", type: "CLAS", line: 31, text: "lo->m( ).", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_X", type: "CLAS", line: 32, text: "b = 2.", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_Y", type: "CLAS", line: 7, text: "c = 3.", scope: "ZCL_Y→M", included: true }];
  const sites = [{ name: "ZREP", line: 15, callees: ["ZCL_X→RUN"] }, { name: "ZCL_X", line: 31, callees: ["ZCL_Y→M"] }];
  const context = vm.createContext({ window: { vertexFlowGraph: flowGraph }, staticFlow: { formula: { nodes: [], edges: [], maxLevel: 0 }, panes: { formula: "", expression: "" }, rows: rows.map(w => ({ ...w, aceLine: w.line, source: "s:" + w.name, location: w.scope.replace("→", "->") })), sites, point: { url: "u", line: 10 }, name: "ZREP" }, sharedIds: null, sharedNodes: null,
    pathUrl: (w) => "/" + w.name, notice: () => {} });
  vm.runInContext(part("function staticFlowGraph(mode,quiet){", "function sharedFlowGraph(mode){"), context);
  const graph = mode => JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph(" + JSON.stringify(mode) + ")", context).bseFlow));
  const steps = graph("steps");
  const op = line => steps.nodes.find(n => n.type === "operation" && n.line === line);
  const parent = node => steps.nodes.find(n => n.id === steps.edges.find(e => e.to === node.id).from);
  assert.equal(steps.nodes.filter(n => n.type === "method").length, 3, "each routine is a frame of its own: the event, RUN and M");
  assert.equal(parent(parent(op(30))).line, 15, "RUN's frame hangs under the statement that calls it");
  assert.equal(parent(op(30)).location, "ZCL_X→RUN", "and RUN's first statement is in it");
  assert.equal(parent(parent(op(7))).line, 31, "M's under the call in RUN");
  assert.deepEqual([op(15).stack, op(30).stack, op(31).stack, op(7).stack], [1, 2, 2, 3], "the stack deepens with each call");
  const order = steps.nodes.filter(n => n.type === "operation").map(n => n.line);
  assert.deepEqual(order, [15, 30, 31, 7, 32, 16], "a routine is drawn where it is called: before the statements that follow the call");
  assert.equal(op(7).bse && op(31).bse && op(15).bse, true, "what leads to the slice is in it");
  const classes = graph("classes"), names = classes.nodes.map(n => n.text);
  assert.deepEqual(names, ["ZREP", "ZCL_X", "ZCL_Y"], "the program is one box");
  assert.deepEqual(classes.nodes.map(n => n.stack), [0, 1, 2], "a class stands at the depth of the call that reached it");
  assert.equal(JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph('classes')", context))).maxStack, 2, "so the depth control reaches as deep as the calls do");
  const link = (a, b) => classes.edges.some(e => classes.nodes.find(n => n.id === e.from).text === a && classes.nodes.find(n => n.id === e.to).text === b);
  assert.deepEqual([link("ZCL_X", "ZCL_Y"), link("ZREP", "ZCL_X")], [true, true]);
});

test("the place is one line: the program, the routines called from it, the line; what started the object is left out", () => {
  const element = () => { const e = { children: [], hidden: false, attributes: {}, appendChild(c) { e.children.push(c); }, getAttribute: name => e.attributes[name], set textContent(v) { e.text = v; e.children = []; }, get textContent() { return e.text; } }; return e; };
  const nodes = {}, $ = id => nodes[id] || (nodes[id] = element());
  const context = vm.createContext({ $, document: { createElement: element }, INITIAL: { local: true }, picture: { system: "Transpiler" },
    poolName: program => String(program || "").replace(/=+C[PIOU]$/i, ""), shownDepth: frames => frames.length - (context.below || 0) });
  vm.runInContext(part("function drawPath(frames){", "function drawStack(recorded){"), context);
  const path = frames => { context.frames = frames; vm.runInContext("drawPath(frames)", context); return nodes.path.children.map(c => c.text).join(" > "); };
  const frames = [{ program: "ZCL_PRICE_ROAD", unit: "ZIF_PRICING~CALCULATE_BASE", line: 21 }, { program: "ZCL_FACADE", unit: "RUN", line: 9 }, { program: "ZLAB", unit: "START-OF-SELECTION", line: 3 }];
  assert.equal(path(frames), "ZLAB > RUN > CALCULATE_BASE : 21");
  assert.deepEqual([nodes.title.hidden, nodes.stackopen.hidden, nodes.stackopen.text, nodes.stacksec.hidden], [true, false, "Stack 3 \u25be", true]);
  nodes.stackopen.attributes["aria-expanded"] = "true"; path(frames);
  assert.equal(nodes.stacksec.hidden, false, "the table stays open over the stops");
  assert.equal(path([{ program: "ZCL_A====CP", unit: "RUN", line: 4 }]), "ZCL_A > RUN : 4", "a class names its method at the bottom too");
  assert.equal(path([{ program: "ZLAB", unit: "START-OF-SELECTION", line: 3 }]), "ZLAB : 3");
  context.INITIAL = {}; context.picture.system = "A4H"; context.below = 1;
  assert.equal(path([{ program: "SAPLZFG", unit: "Z_FM", line: 2 }, { program: "SAPLSEUJ", unit: "TEST", line: 1 }]), "A4H > SAPLZFG > Z_FM : 2", "SAP: its system, without the test frame below");
  assert.equal(path(null), "");
  assert.deepEqual([nodes.title.hidden, nodes.stackopen.hidden, nodes.stacksec.hidden], [false, true, true], "no stack: the title, no button and no table");
});

test("the flow is drawn while its tab is shown; behind another tab it waits for the tab to open", () => {
  let shown = false, drawn = 0;
  const context = vm.createContext({ paneOn: () => shown, renderFlow: async () => { drawn++; }, failed() {} });
  vm.runInContext(part("var flowBusy=false", "function renderFlow(){"), context);
  vm.runInContext("showFlow()", context);
  assert.deepEqual([drawn, vm.runInContext("flowStale", context)], [0, true]);
  shown = true;
  vm.runInContext("showFlow()", context);
  assert.deepEqual([drawn, vm.runInContext("flowStale", context)], [1, false]);
});

test("recorded Flow renders once when MCP source is absent and another source cannot be read", async () => {
  const urls = ["vertex-source:/mcp/SAPLSTD", "adt:/missing"];
  const timeline = urls.map(url => ({at: {url}}));
  let scans = 0, draws = 0;
  const reads = [], notices = [], errors = [];
  timeline.some = function (...args) {
    assert.equal(++scans, 1, "Flow must not retry indefinitely");
    return Array.prototype.some.apply(this, args);
  };
  const context = vm.createContext({
    $: () => ({classList: {toggle() {}}}), flow: {timeline}, staticFlow: null, texts: {}, norm: url => url,
    paneOn: () => true, flowMode: "classes", flowGrouping: "classes",
    debug: async (_, {url}) => { reads.push(url); throw Error("Source unavailable"); },
    notice: text => notices.push(text), failed: error => errors.push(error),
    loadFlowGraph: async () => { context.graphReady=true; }, loadMermaid: async () => {}, initializeFlowMermaid() {}, syncFlowSource: () => "record",
    buildReading: () => {assert.equal(context.graphReady,true);return {};}, withRecordFormula: async data => { assert.equal(data.sourcesRead, true); return data; },
    window: {vertexFlow: {redraw() { draws++; }}}, openRecordFlow() {}, markNow() {}
  });
  vm.runInContext(part("var flowBusy=false", "function recordSteps(){"), context);
  await vm.runInContext("showFlow()", context);
  assert.deepEqual(reads, [urls[1]]);
  assert.equal(notices.length, 1);
  assert.equal(draws, 1);
  assert.deepEqual(errors, []);
});

test("the tab follows the program: the breakpoints before anything has run, the variables at a stop, and the reader's own choice in between", () => {
  let shown = "varsec"; const offered = {};
  const context = vm.createContext({ steplog: { rows: [] }, flow: {}, tabChosen: false, staticVars: null, paneOn: id => id === shown, setPane: id => { shown = id; },
    offerTab: (id, on) => { offered[id] = on; }, autoVariables: () => { context.read = (context.read || 0) + 1; } });
  vm.runInContext(part("var autoStopped=null", "function syncRunOnly(p){"), context);
  const apply = p => vm.runInContext("autoPanes(" + JSON.stringify(p) + ")", context);
  apply({ stopped: null, breakpoints: [] });
  assert.deepEqual([shown, offered.logsec, context.read], ["varsec", false, 1], "nothing yet: the variables declared, and no log before anything has run");
  apply({ stopped: null, breakpoints: [{ id: 1 }] });
  assert.equal(shown, "bpsec", "the first point set while listening shows the breakpoints");
  shown = "varsec"; context.tabChosen = true;
  apply({ stopped: null, breakpoints: [] });
  apply({ stopped: null, breakpoints: [{ id: 2 }] });
  assert.equal(shown, "varsec", "the tab the reader chose stays");
  shown = "bpsec";
  apply({ stopped: { frames: [] }, breakpoints: [{ id: 1 }] });
  assert.deepEqual([shown, context.tabChosen, offered.logsec], ["varsec", false, true], "stopped: the variables, whatever was chosen before, and the log");
  shown = "flowpane";
  apply({ stopped: null, breakpoints: [{ id: 1 }] });
  apply({ stopped: { frames: [] }, breakpoints: [{ id: 1 }] });
  assert.equal(shown, "flowpane", "the flow is not left by itself");
  shown = "outsec"; context.steplog.rows.push({});
  apply({ stopped: null, breakpoints: [{ id: 1 }] });
  assert.deepEqual([shown, offered.logsec], ["outsec", true], "the run is over: its list and its log stay");
});

test("a routine no call of the flow reaches is not drawn under the program, and the notice says so", () => {
  const rows = [
    { name: "ZREP", type: "PROG", line: 15, text: "DATA(r) = NEW zcl_x( )->run( ).", scope: "ZREP→START-OF-SELECTION", included: false },
    { name: "ZCL_X", type: "CLAS", line: 30, text: "a = 1.", scope: "ZCL_X→RUN", included: false },
    { name: "ZCL_Y", type: "CLAS", line: 5, text: "n = 'Y'.", scope: "ZCL_Y→NAME", included: false }];
  const context = vm.createContext({ window: { vertexFlowGraph: flowGraph }, staticFlow: { formula: { nodes: [], edges: [], maxLevel: 0 }, panes: { formula: "", expression: "" }, rows: rows.map(w => ({ ...w, aceLine: w.line, source: "s:" + w.name, location: w.scope.replace("→", "->") })), sites: [{ name: "ZREP", line: 15, callees: ["ZCL_X→RUN"] }], point: { url: "u", line: 10 }, name: "ZREP" },
    sharedIds: null, sharedNodes: null, pathUrl: (w) => "/" + w.name, notice: text => { context.said = text; } });
  vm.runInContext(part("function staticFlowGraph(mode,quiet){", "function sharedFlowGraph(mode){"), context);
  const graph = JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph('methods')", context).bseFlow));
  assert.deepEqual(graph.nodes.map(n => n.text), ["ZREP", "START-OF-SELECTION", "ZCL_X=>RUN"], "ZCL_Y=>NAME is nowhere in it");
  assert.match(context.said, /1 routine .*ZCL_Y=>NAME/);
});

test("with no value chosen the Full/BSE toggle is hidden and the diagram reads Full", () => {
  const classes = new Set(), clicked = [];
  const full = { classList: { contains: () => false }, click: () => clicked.push("full") };
  const flowChoice = { classList: { contains: () => false }, click: () => clicked.push("flow") };
  const context = vm.createContext({ chosenValue: null, $: () => ({ textContent: "", hidden: false, appendChild() {} }),
    document: { body: { classList: { toggle: (name, on) => { on ? classes.add(name) : classes.delete(name); } } }, querySelector: selector => /flow-scope/.test(selector) ? full : flowChoice } });
  // The head of the function: everything it does with no value chosen.
  const start = page.indexOf("function drawChosen(){");
  vm.runInContext(page.slice(start, page.indexOf("var chip=", start)) + "var chip=$(\"chosenvalue\");if(!chosenValue){chip.hidden=true;return;}}", context);
  vm.runInContext("drawChosen()", context);
  assert.equal(classes.has("no-value"), true, "no value: the toggle is hidden by the style on the body");
  assert.deepEqual(clicked, ["full", "flow"], "and the scope is put back on Full, the type on FLOW: Formula needs a value");
  assert.ok(page.includes('body.no-value div[aria-label="FLOW scope"],body.no-value div[data-mode-toggle]{display:none!important}'), "the style that hides it, and the FLOW / Formula toggle with it: Formula needs a value");
});

test("a call to a routine the flow lists no statement of is still drawn, as a block with nothing under it", () => {
  const rows = [
    { name: "ZREP", type: "PROG", line: 15, text: "lo_log->add( ).", scope: "ZREP" + String.fromCharCode(0x2192) + "START-OF-SELECTION", included: false }];
  const sites = [{ name: "ZREP", line: 15, callees: ["ZCL_LOG" + String.fromCharCode(0x2192) + "ADD"] }];
  const context = vm.createContext({ window: { vertexFlowGraph: flowGraph }, staticFlow: { formula: { nodes: [], edges: [], maxLevel: 0 }, panes: { formula: "", expression: "" }, rows: rows.map(w => ({ ...w, aceLine: w.line, source: "s:" + w.name, location: "ZREP->START-OF-SELECTION" })), sites, point: { url: "u", line: 10 }, name: "ZREP" },
    sharedIds: null, sharedNodes: null, pathUrl: (w) => "/" + w.name, notice: () => {} });
  vm.runInContext(part("function staticFlowGraph(mode,quiet){", "function sharedFlowGraph(mode){"), context);
  const graph = mode => JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph(" + JSON.stringify(mode) + ")", context).bseFlow));
  for (const mode of ["steps", "methods"]) {
    const g = graph(mode), stub = g.nodes.find(n => n.text === "ZCL_LOG=>ADD");
    assert.ok(stub, mode + ": the called routine is a node");
    assert.equal(stub.source, "", "with no source to open");
    const from = g.nodes.find(n => n.id === g.edges.find(e => e.to === stub.id).from);
    assert.equal(mode === "steps" ? from.line : from.text, mode === "steps" ? 15 : "START-OF-SELECTION", "under the call that makes it");
  }
  const classes = graph("classes");
  assert.deepEqual(classes.nodes.map(n => n.text), ["ZREP", "ZCL_LOG"], "the program is one box");
  assert.deepEqual(classes.edges.map(e => e.from + ">" + e.to), [classes.nodes[0].id + ">" + classes.nodes[1].id]);
});

test("a variable of a structure type opens to its components before the run, and a component can be followed by its path", () => {
  const element = tag => {
    const el = { tag, children: [], className: "", style: {}, attrs: {}, classList: { set: new Set(), add(n) { this.set.add(n); }, contains(n) { return this.set.has(n); } },
      appendChild(c) { el.children.push(c); return c; }, set innerHTML(v) { el.children = []; } };
    Object.defineProperty(el, "rows", { get: () => el.children.filter(c => c.tag === "tr") });
    return el;
  };
  const on = { classList: { contains: () => true } }, box = element("div");
  const context = vm.createContext({ watchOnDoubleClick() {}, staticVars: { object_name: "ZREP", name: "", scope: "", params: [], locals: [], globals: [{ name: "ls_result", type: "zif=>ty",
      components: [{ name: "shipment_id", type: "char10" }, { name: "amount", type: "decfloat34" }] }, { name: "lv_scenario", type: "" }] }, staticOpen: {}, chosenValue: null,
    $: id => id === "filter" ? { value: "" } : on, document: { createElement: element, createTextNode: text => ({ tag: "#text", text }) },
    openValueMenu: (path) => { context.menu = path; }, drawVars: () => { context.redrawn = true; } });
  vm.runInContext(page.slice(page.indexOf("function drawStaticVars(box){"), page.indexOf("function drawVars(){")), context);
  const draw = () => { const b = element("div"); vm.runInContext("drawStaticVars(__box)", Object.assign(context, { __box: b })); return b.children[0].rows; };
  const closed = draw();
  assert.equal(closed.length, 3, "a structure starts closed");
  closed[1].children[0].children[0].onclick({ stopPropagation() {} });
  const rows = draw();
  assert.equal(rows.length, 5, "open: its two components follow it");
  assert.equal(rows[2].children[0].children[1].text, "shipment_id");
  rows[3].oncontextmenu({ preventDefault() {}, stopPropagation() {}, clientX: 1, clientY: 2 });
  assert.equal(context.menu, "LS_RESULT-AMOUNT", "a component is followed by its path");
});

test("the variables before the run follow the reader's place: a routine shows its own, the program's globals otherwise, and a stale answer is dropped", async () => {
  const toggles = { globals: new Set(["on"]), locals: new Set(), params: new Set() }, asked = [], waiting = [];
  const el = id => ({ classList: { toggle: (name, on) => { on ? toggles[id].add(name) : toggles[id].delete(name); }, add: name => toggles[id].add(name), contains: name => toggles[id].has(name) } });
  const context = vm.createContext({ staticVars: null, picture: { stopped: null }, series: null, object: { name: "ZREP", type: "PROG" },
    askOrigin: request => new Promise(ok => { asked.push(request.variables); waiting.push(ok); }), $: el, paneOn: () => true, setPane: () => {},
    notice: () => {}, drawVars: () => { context.drawn = (context.drawn || 0) + 1; }, window: {} });
  vm.runInContext(page.slice(page.indexOf("var staticVars=null,staticOpen"), page.indexOf("function drawStaticVars(box){")), context);
  const answer = (name, extra) => ({ object_name: "ZREP", object_type: "PROG", name, scope: name ? "ZREP->" + name : "", params: [], locals: [], globals: name ? null : [], ...extra });
  // no cursor, no point: the program under debug, globals
  const first = vm.runInContext("autoVariables()", context);
  assert.deepEqual([asked[0].object_name, asked[0].object_type, asked[0].line], ["ZREP", "PROG", undefined]);
  waiting[0](answer("")); await first;
  assert.deepEqual([toggles.globals.has("on"), toggles.locals.has("on")], [true, true], "outside every routine the globals are shown");
  // the cursor stands in a routine: its parameters and locals, and no globals
  context.window.sdeCursor(JSON.stringify({ object_name: "ZREP", object_type: "PROG", line: 22 }));
  assert.equal(asked[1].line, 22, "the cursor's line is the place");
  waiting[1](answer("F"));
  await new Promise(r => setImmediate(r));
  assert.deepEqual([toggles.globals.has("on"), toggles.locals.has("on"), toggles.params.has("on")], [false, true, true], "in a routine: locals and params, not globals");
  // two questions, the older answered last: it is dropped
  context.window.sdeCursor(JSON.stringify({ object_name: "ZREP", object_type: "PROG", line: 30 }));
  context.window.sdeCursor(JSON.stringify({ object_name: "ZREP", object_type: "PROG", line: 5 }));
  waiting[3](answer(""));
  await new Promise(r => setImmediate(r));
  waiting[2](answer("G"));
  await new Promise(r => setImmediate(r));
  assert.equal(vm.runInContext("staticVars.name", context), "", "the newer answer stands");
  // a stopped program has real variables: nothing is asked
  context.picture.stopped = { frames: [] };
  const before = asked.length;
  await vm.runInContext("autoVariables()", context);
  assert.equal(asked.length, before);
});

test("SYST and Initials are offered only while the program is stopped, Initials at a recorded stop too", () => {
  const shown = { syst: { style: {} }, initials: { style: {} } };
  const context = vm.createContext({ picture: { stopped: null }, INITIAL: {}, $: id => shown[id], replayAt: null, stops: () => 3 });
  vm.runInContext(part("function syncVarSwitches(){", "function drawVars(){"), context);
  vm.runInContext("syncVarSwitches()", context);
  assert.deepEqual([shown.syst.style.display, shown.initials.style.display], ["none", "none"], "no values yet: no switches for them");
  context.picture.stopped = { frames: [] };
  vm.runInContext("syncVarSwitches()", context);
  assert.deepEqual([shown.syst.style.display, shown.initials.style.display], ["", ""], "stopped: both are there");
  context.picture.stopped = null; context.replayAt = 1;
  vm.runInContext("syncVarSwitches()", context);
  assert.deepEqual([shown.syst.style.display, shown.initials.style.display], ["none", ""], "a recorded stop: its values, of which SY is none");
});

/* What Variables shows at a recorded stop: a line per heading and per variable. */
function recordedList(timeline, at, { filter = "", on = [], local = true } = {}) {
  const lines = [], element = () => ({ children: [], appendChild(child) { this.children.push(child); if (child.colSpan) lines.push(child); }, set textContent(text) { this.text = text; }, get textContent() { return this.text; } });
  const context = vm.createContext({ document: { createElement: element }, INITIAL: { local }, flow: { timeline }, groupOn: () => true,
    $: id => id === "filter" ? { value: filter } : id === "vars" ? element() : { classList: { contains: () => on.includes(id) } },
    drawRecordedTree: (table, name) => lines.push({ text: "  " + name }) });
  vm.runInContext(part("function initial(v){", "/* Which switch a group of SAP's answers to") + part("/* Whether a recorded value is initial", "/* One stop into the record, once"), context);
  vm.runInContext("drawRecordedVars(" + at + ")", context);
  return lines.map(entry => entry.text);
}

test("Filter and Initials thin the variables of a recorded stop as they do a live one's", () => {
  const cur = { owner: "ZREP", name: "RUN" };
  const timeline = [{ cur, stack: [1], vars: [{ name: "Locals", children: [{ name: "lv_sum", value: 5 }, { name: "lv_zero", value: 0 }, { name: "lv_text", value: "" },
    { name: "lv_null", value: null }, { name: "lv_date", value: "00000000" }, { name: "lt_empty", value: [] }, { name: "lt_rows", value: [1] }, { name: "ls_x", value: { a: 0 } }] },
    { name: "SY", children: [{ name: "SY-SUBRC", value: 0 }] }] }];
  assert.deepEqual(recordedList(timeline, 0, { on: ["initials", "syst"] }).length, 11, "Initials on: every variable, and its groups");
  assert.deepEqual(recordedList(timeline, 0, { on: ["syst"] }),
    ["Locals \u00b7 read at this stop", "  lv_sum", "  lt_rows", "  ls_x", "SY \u00b7 read at this stop", "  SY-SUBRC"], "off: the filled ones, and SY whole");
  assert.deepEqual(recordedList(timeline, 0, { filter: " Lt_ ", on: ["initials"] }), ["Locals \u00b7 read at this stop", "  lt_empty", "  lt_rows"]);
  const sap = [{ cur, stack: [1], varsDelta: true, vars: [{ name: "Locals", children: [{ name: "LV_A", value: "0", meta: "simple" }, { name: "LT_0", value: "<table, 0 rows>", meta: "table", lines: 0 },
    { name: "LT_2", value: "<table, 2 rows>", meta: "table", lines: 2 }, { name: "LT_OLD", value: "<table, 2 rows>", meta: "table" }, { name: "LO_A", value: "<objectref>", meta: "objectref" }] }] }];
  assert.deepEqual(recordedList(sap, 0, { local: false }), ["Locals \u00b7 read at this stop", "  LT_2", "  LT_OLD", "  LO_A"], "a SAP record: by the kind and the row count it kept");
  const watched = [{ cur, stack: [1], watch: { read: [{ name: "LV_A" }, { name: "LV_B" }] } }];
  assert.equal(recordedList(watched, 0, { filter: "LV_B" }).length, 1, "the watched values too");
});

test("a recorded stop says at which stop its values were read: this one, or the last one read in the routine", () => {
  const cur = { owner: "ZREP", name: "RUN" }, vars = [{ name: "Locals", children: [{ name: "lv_a", value: "1" }] }];
  const timeline = [{ cur, stack: [1], vars, varsDelta: true }, { cur: { owner: "ZCL_A", name: "GO" }, stack: [1, 2], vars, varsDelta: true }, { cur, stack: [1] }, { cur, stack: [1], vars: [], varsDelta: true }];
  const heading = at => recordedList(timeline, at, { local: false })[0];
  assert.deepEqual([0, 1, 2, 3].map(heading), ["Locals \u00b7 read at this stop", "Locals \u00b7 read at this stop", "Locals \u00b7 as read at stop 1", "Locals \u00b7 read at this stop"]);
});

test("a run in SAP sees a watched variable of a routine it enters, whatever is recorded", () => {
  const rows = [{ name: "LS_R-A", when: "> 10", follow: true }, { name: "CS_C-A", when: "> 10", from: "LS_R-A" }, { name: "GV", when: "" }];
  const context = vm.createContext({ watchList: () => rows });
  vm.runInContext(line("watchText") + part("function watchReached(", "/* The first recorded stop after") + part("function watchRun(){", "function drawWatchHits()"), context);
  context.run = vm.runInContext("watchRun()", context);
  const at = (units, values) => { context.frames = units.map(unit => ({ program: "ZP", include: "ZP", unit })).reverse();
    context.values = Object.entries(values).map(([name, value]) => ({ name, value })); return [...vm.runInContext("run.take(frames,values)", context)]; };
  assert.deepEqual([...context.run.names], ["LS_R-A", "CS_C-A", "GV"]);
  at(["MAIN"], { "LS_R-A": "0", GV: "5" });
  assert.deepEqual(at(["MAIN", "BASE"], { "CS_C-A": "0", GV: "5" }), [], "a global seen in another routine is not new");
  assert.deepEqual(at(["MAIN", "BASE"], { "CS_C-A": "8370", GV: "5" }), ["CS_C-A"]);
  assert.deepEqual(at(["MAIN"], { "LS_R-A": "8370", GV: "5" }), [], "the same value under its other name");
  assert.deepEqual(at(["MAIN", "FUEL"], { "CS_C-A": "8370", GV: "6" }), ["GV"]);
  assert.deepEqual(at(["MAIN", "FUEL"], { "CS_C-A": "9118", GV: "6" }), ["CS_C-A"]);
  assert.deepEqual(at(["MAIN"], { "LS_R-A": "9118", GV: "6" }), []);
  assert.deepEqual(at(["MAIN"], { "LS_R-A": "9", GV: "6" }), [], "the condition does not hold");
  assert.deepEqual(at(["MAIN"], { "LS_R-A": "9118", GV: "6" }), ["LS_R-A"], "gone and there again");
});

test("a breakpoint set while the player stands at a recorded stop leaves that stop's stack; a program that moved shows its own", () => {
  const drawn = [], timeline = [{ stack: ["past"] }, { stack: ["last"] }], none = () => {};
  const context = vm.createContext({ flow: { timeline }, replayAt: 0, series: null, picture: { ended: 0, stopped: { at: "ZREP:5", frames: [] } }, INITIAL: {}, variablesStarted: true, lastEnded: 0, stopKey: "ZREP:5|", current: {}, previous: {}, lastStep: null, scopes: null,
    recording: () => false, currentFrame: () => null, drawStack: stack => drawn.push(stack ? stack[0] : "live"), syncRunOnly: none, autoPanes: none, publishDebugContext: none, drawBreakpoints: none, drawWatchpoints: none, drawButtons: none, markSource: none,
    drawVars: none, functionOf: none, show: () => Promise.resolve(), loadScopes: none, refreshGrids: none, armWatches: none, readWatched: none, endedNotice: none, failed: none });
  vm.runInContext(line("recordedStack") + line("samePlace") + part("function apply(p){", "/* ---------- reading again only what a statement named"), context);
  const apply = p => vm.runInContext("apply(" + JSON.stringify(p) + ")", context);
  const at = (place, ended = 0) => ({ ended, stopped: place ? { at: place, frames: [] } : null, breakpoints: [] });
  apply(at("ZREP:5"));
  assert.deepEqual(drawn, ["past"], "the program stands where it stood");
  context.currentFrame = () => ({ n: 0, label: "ZREP:6", url: "u", line: 6 });
  apply(at("ZREP:6"));
  vm.runInContext("apply(picture)", context);
  context.series = {}; apply(at("ZREP:6")); context.series = null;
  assert.deepEqual(drawn.slice(1), ["live", "live", "live"], "it moved, a run is over, a run is going");
  apply(at(null, 1));
  apply(at(null, 1));
  assert.deepEqual(drawn.slice(4), ["live", "past"], "ended: the record is all there is");
  context.replayAt = null; apply(at(null, 1));
  assert.equal(drawn[6], "live", "the player does not stand at a recorded stop");
});

test("a transpiler run's stack says what each routine is, as its record does", () => {
  const context = vm.createContext({ INITIAL: { name: "ZREP" }, flow: { timeline: [] } });
  vm.runInContext(part("function localPush(trace){", '$("run").onclick=function(){'), context);
  context.trace = [{ owner: "ZCL_A", routine: "CONSTRUCTOR", file: "a", line: 3, changed: {}, stack: [{ owner: "ZCL_A", unit: "CONSTRUCTOR_", kind: "METHOD" },
    { owner: "ZREP", unit: "SUB", kind: "FORM" }, { owner: "ZREP", unit: "ZREP", kind: "EVENT" }] },
    { owner: "ZREP", routine: "SUB", file: "z", line: 9, changed: {}, stack: [{ owner: "ZREP", unit: "SUB" }, { owner: "ZREP", unit: "ZREP" }] }];
  vm.runInContext("localPush(trace)", context);
  const stack = at => context.flow.timeline[at].stack.map(f => [f.unitType, f.unit, f.label].join("/"));
  assert.deepEqual(Array.from(stack(0)), ["METHOD/CONSTRUCTOR/METHOD CONSTRUCTOR", "FORM/SUB/FORM SUB", "EVENT/ZREP/EVENT ZREP"]);
  assert.deepEqual(Array.from(stack(1)), ["/SUB/SUB", "/ZREP/ZREP"], "a run recorded before the types were says none");
});

test("a path ends at the statement of its end point: nothing after it is drawn, and what it calls is not", () => {
  const arrow = String.fromCharCode(0x2192);
  const row = (name, type, line, text, scope) => ({ name, type, line, aceLine: line, text, scope, source: "s:" + name, location: scope.replace(arrow, "->"), included: false });
  const rows = [row("ZREP", "PROG", 10, "a = 1.", "ZREP" + arrow + "START-OF-SELECTION"), row("ZREP", "PROG", 15, "lo->run( ).", "ZREP" + arrow + "START-OF-SELECTION"),
    row("ZREP", "PROG", 16, "WRITE a.", "ZREP" + arrow + "START-OF-SELECTION"), row("ZCL_X", "CLAS", 30, "x = 1.", "ZCL_X" + arrow + "RUN"),
    row("ZCL_X", "CLAS", 31, "lo2->deep( ).", "ZCL_X" + arrow + "RUN"), row("ZCL_X", "CLAS", 32, "z = 3.", "ZCL_X" + arrow + "RUN"), row("ZCL_Y", "CLAS", 5, "q = 1.", "ZCL_Y" + arrow + "DEEP")];
  const sites = [{ name: "ZREP", line: 15, callees: ["ZCL_X" + arrow + "RUN"] }, { name: "ZCL_X", line: 31, callees: ["ZCL_Y" + arrow + "DEEP"] }];
  const context = vm.createContext({ window: { vertexFlowGraph: flowGraph }, staticFlow: { formula: { nodes: [], edges: [], maxLevel: 0 }, panes: { formula: "", expression: "" }, rows, sites, point: { url: "u", line: 10 }, name: "ZREP", stopAt: { name: "ZCL_X", line: 31 } },
    sharedIds: null, sharedNodes: null, pathUrl: () => "", notice: () => { context.noticed = true; } });
  vm.runInContext(part("function staticFlowGraph(mode,quiet){", "function sharedFlowGraph(mode){"), context);
  const graph = mode => JSON.parse(JSON.stringify(vm.runInContext("staticFlowGraph(" + JSON.stringify(mode) + ")", context).bseFlow));
  const lines = graph("steps").nodes.filter(n => n.type === "operation").map(n => n.line);
  assert.deepEqual(lines, [10, 15, 30, 31], "the end statement is the last: not the WRITE after the call, not 32, not what 31 calls");
  assert.ok(!graph("steps").nodes.some(n => /DEEP/.test(n.text)), "no block for the routine the end statement would call");
  assert.deepEqual(graph("methods").nodes.map(n => n.text), ["ZREP", "START-OF-SELECTION", "ZCL_X=>RUN"], "the same in the routines' reading");
  assert.ok(!context.noticed, "and no notice of routines that are not drawn: a path leaves them out on purpose");
});

test("the breakpoints give way to the declared variables, not when the reader has chosen them or another tab is shown", async () => {
  const opened = [];
  let shown = "bpsec";
  const toggle = { classList: { toggle() {}, add() {}, contains: () => true } };
  const context = vm.createContext({ staticVars: null, picture: { stopped: null }, series: null, object: { name: "ZREP", type: "PROG" },
    askOrigin: () => Promise.resolve({ object_name: "ZREP", object_type: "PROG", name: "", scope: "", params: [], locals: [], globals: [] }), $: () => toggle,
    paneOn: id => id === shown, setPane: id => { opened.push(id); }, notice: () => {}, drawVars: () => {}, window: {} });
  vm.runInContext(page.slice(page.indexOf("var staticVars=null,staticOpen"), page.indexOf("function drawStaticVars(box){")), context);
  const ask = () => vm.runInContext("askVariables({object_name:'ZREP',object_type:'PROG'})", context);
  await ask();
  assert.deepEqual(opened, ["varsec"], "the answer opens them");
  shown = "flowpane";
  await ask();
  shown = "bpsec"; context.tabChosen = true;
  await ask();
  assert.deepEqual(opened, ["varsec"], "a click on a method does not take the reader from the flow or from the breakpoints they chose");
});

test("the chats and Copy context get one text: what ran, with a value only where it changed, and what the analysis says can happen", () => {
  const arrow = String.fromCharCode(0x2192);
  const frame = (name, line) => ({ label: name + ":" + line, program: name.split("=>")[0], unit: name, line });
  const stop = (stackNames, cur, line, extra) => ({ cur: { name: cur, owner: cur.split("=>")[0] }, stack: stackNames.map((n, i) => frame(n, i ? 1 : line)), ...extra });
  const globals = children => ({ vars: [{ name: "Globals", children }] }), locals = children => ({ vars: [{ name: "Locals", children }] });
  const watch = read => ({ watch: { read } });
  const timeline = [
    stop(["ZREP"], "ZREP", 10, globals([{ name: "GV_A", type: "I", value: "1" }, { name: "LV_PASSWORD", type: "STRING", value: "hunter22" }, { name: "P_X", type: "\\TYPE=%_T00006S00000000O0000000293", value: "" }])),
    stop(["ZREP"], "ZREP", 15, watch([{ name: "GV_A", type: "I", value: "1" }])),
    stop(["ZCL_X=>RUN", "ZREP"], "ZCL_X=>RUN", 30, locals([{ name: "LS_S", type: "Type TY_S in ZIF_T", value: { A: "", B: "2" } }, { name: "LO_X", type: "{O:initial}", value: "<objectref {O:initial}>" }])),
    stop(["ZCL_X=>RUN", "ZREP"], "ZCL_X=>RUN", 30),
    stop(["ZCL_Y=>M", "ZCL_X=>RUN", "ZREP"], "ZCL_Y=>M", 7, watch([{ name: "LS_X", type: "I", value: "7" }])),
    stop(["ZCL_X=>RUN", "ZREP"], "ZCL_X=>RUN", 31, locals([{ name: "LS_S", type: "Type TY_S in ZIF_T", value: { A: "", B: "3" } }])),
    stop(["ZCL_Y=>M", "ZCL_X=>RUN", "ZREP"], "ZCL_Y=>M", 7, watch([{ name: "LS_X", type: "I", value: "7" }]))];
  const row = (name, line, text, included) => ({ name, type: "PROG", line, aceLine: line, text, scope: name + arrow + "RUN", source: "s", location: name + "->RUN", included: !!included });
  const context = vm.createContext({ flow: { timeline }, chosenValue: { name: "LS_X" }, inSlice: (o, l) => o === "ZCL_X" && l === 30,
    INITIAL: { local: false }, sessionId: "a1b2c3d4-0000-4000-8000-000000000000", replayAt: null, watchRows: [{ name: "LS_X", when: "> 5" }],
    picture: { stopped: { at: "s7" } }, object: { name: "ZREP", type: "PROG" }, window: { vertexFlow: { depth: () => context.depth } }, depth: null,
    staticFlow: { rows: [row("ZREP", 10, "a = 1."), row("ZREP", 15, "b = 2.", true)], name: "ZREP", from: 10, stopAt: { name: "ZREP", line: 15 } },
    staticFlowGraph: () => ({ sequence: [row("ZREP", 10, "a = 1."), row("ZREP", 15, "b = 2.", true)] }), MAX_CONTEXT: 150, redSuspects: () => [], shownFormula: () => null,
    texts: { zrep: ["REPORT zrep."] }, norm: u => String(u).toLowerCase() });
  vm.runInContext(part("var SECRET_NAME=", "var contextTimer=null;"), context);
  const read = () => JSON.parse(JSON.stringify(vm.runInContext("debugContext()", context)));
  const stops = text => text.split("\n").filter(l => /^#\d/.test(l));
  const under = (text, n) => { const lines = text.split("\n"), at = lines.findIndex(l => l.startsWith("#" + n + " ")); const out = [];
    for (let i = at + 1; i < lines.length && lines[i].startsWith("  "); i++) out.push(lines[i].trim()); return out; };
  let got = read();
  assert.deepEqual([got.session_id, got.stops, got.object.name], ["a1b2c3d4-0000-4000-8000-000000000000", 7, "ZREP"], "the host still learns which recording it is");
  assert.match(got.text, /Record: SAP debugger session a1b2c3d4-0000-4000-8000-000000000000, 7 stops/);
  assert.match(got.text, /Cite a stop as \[session a1b2c3d4 step N\]/);
  assert.match(got.text, /Watched: LS_X \(> 5\)/);
  assert.deepEqual(stops(got.text).map(l => l.split("  ")[0]), ["#1 s0 a1 ZREP:10", "#2 s0 a1 ZREP:15", "#3 s1 a2 ZCL_X=>RUN:30", "#5 s2 a3 ZCL_Y=>M:7", "#6 s1 a2 ZCL_X=>RUN:31", "#7 s2 a4 ZCL_Y=>M:7"],
    "a stop per line with its number in the record, the depth and the call; a repeated place once; the method entered again is a new call");
  assert.match(stops(got.text)[2], /\[slice\]$/, "a statement of the slice is marked");
  assert.deepEqual(under(got.text, 1), ["GV_A : I = 1", "LV_PASSWORD : STRING = [REDACTED secret-1 type=string length=8 initial=false]", "P_X = ''"],
    "a credential's value is masked, a generated type is no type, empty is ''");
  assert.doesNotMatch(got.text, /hunter22/);
  assert.deepEqual(under(got.text, 2), [], "a watched global that did not change is not listed again");
  assert.deepEqual(under(got.text, 3), ["LS_S : ZIF_T=>TY_S", "LS_S-A = ''", "LS_S-B = 2", "LO_X = <unbound>"], "a structure's type on its own line, then its fields; an unbound reference as such");
  assert.deepEqual(under(got.text, 6), ["LS_S-B = 3"], "only the field that changed");
  assert.deepEqual(under(got.text, 7), ["LS_X : I = 7"], "a new call lists its values again");
  timeline[6].watch = null;
  assert.deepEqual(under(read().text, 7), ["LS_X : I = 7"],
    "a new call that records nothing for a value - the recorders keep a change since the routine's last stop - lists what the routine's previous call ended with");
  timeline[6].watch = { read: [{ name: "LS_X", type: "I", value: "7" }] };
  timeline[5].vars.push({ name: "SQL", children: [{ name: "SELECT 1", type: "", value: "SELECT " + "f, ".repeat(100) + "g FROM t" }] });
  assert.ok(under(read().text, 6).some(l => l.endsWith("g FROM t")), "a SELECT is given whole");
  timeline[5].vars.pop();
  assert.match(got.text, /This record holds no SY field: SY-SUBRC and the other system fields were not read in this run/, "a record without SY says so, not that it keeps the SY fields");
  timeline[1].vars = [{ name: "SY", children: [{ name: "SY-SUBRC", type: "I", value: "4" }] }];
  assert.match(read().text, /Of SY only the fields that decide a branch or carry a message are kept\./);
  assert.deepEqual(under(read().text, 2), ["SY-SUBRC : I = 4"]);
  timeline[2].vars.push({ name: "SY", children: [{ name: "SY-SUBRC", type: "I", value: "4" }] });
  assert.ok(!under(read().text, 3).some(l => l.startsWith("SY-")), "SY is the run's: a field unchanged since another program's stop is not listed again");
  timeline[2].vars.pop(); timeline[2].syError = "no answer";
  assert.ok(under(read().text, 3).includes("(SY fields not read: no answer)"), "a SY that was not read is said");
  delete timeline[2].syError; delete timeline[1].vars;
  assert.match(got.text, /carry the last listed value forward within the same call, a global within the same program, an SY field across the whole run\./);
  assert.match(got.text, /## Static analysis - NOT what ran/);
  assert.match(got.text, /\nZREP:15  b = 2\.  \[slice\]/);
  context.depth = 2;
  assert.deepEqual(stops(read().text).map(l => l.split("  ")[0]), ["#1 s0 a1 ZREP:10", "#2 s0 a1 ZREP:15", "#3 s1 a2 ZCL_X=>RUN:30", "#5 s2 a3 ZCL_Y=>M:7", "#6 s1 a2 ZCL_X=>RUN:31", "#7 s2 a4 ZCL_Y=>M:7"],
    "a stop deeper than the depth control is listed where something was recorded at it");
  timeline[4].watch = null;
  assert.deepEqual(stops(read().text).map(l => l.split("  ")[0]).slice(2, 4), ["#3 s1 a2 ZCL_X=>RUN:30", "#6 s1 a2 ZCL_X=>RUN:31"], "nothing recorded that deep: the stop stays out");
  context.INITIAL = { local: false, secretFields: ["*PIN"] };
  timeline[0].vars[0].children.push({ name: "LV_PIN", type: "N", value: "1234" });
  assert.match(read().text, /LV_PIN : N = \[REDACTED secret-\d type=string length=4 initial=false\]/, "the host's own secret names mask too");
  context.flow = { timeline: [] }; context.staticFlow = null;
  assert.equal(vm.runInContext("debugContext()", context), null, "neither a record nor an analysis: nothing to give");
});
test("the page masks the names the hosts' context protection masks", () => {
  const protection = require("node:fs").readFileSync(path.join(__dirname, "..", "context-protection.js"), "utf8").match(/const SENSITIVE = (\/.*\/i);/)[1];
  assert.equal(page.match(/var SECRET_NAME=(\/.*\/i);/)[1], protection);
});
test("values, types and places are written as a reader knows them", () => {
  const context = vm.createContext({});
  vm.runInContext(part("function promptValue(value,whole){", "function promptPlace("), context);
  const value = v => vm.runInContext("promptValue(" + JSON.stringify(v) + ")", context), type = v => vm.runInContext("promptType(" + JSON.stringify(v) + ")", context);
  assert.deepEqual([value(""), value(null), value("<objectref {O:initial}>"), value("{O:24*\\CLASS=ZCL_CALC_LOG}"), value("{O:5*\\PROGRAM=ZREP\\CLASS=LCL_X}")],
    ["''", "''", "<unbound>", "<ZCL_CALC_LOG instance 24>", "<LCL_X instance 5>"]);
  assert.match(value("x".repeat(250)), /^x{200}… \(250 characters\)$/);
  assert.equal(vm.runInContext("promptValue(" + JSON.stringify("y".repeat(250)) + ",true)", context), "y".repeat(250), "whole where asked");
  assert.deepEqual([value("ZCL_MOD_HAZARD      "), value("      ")], ["ZCL_MOD_HAZARD", "''"], "a character field's trailing blanks are not its value");
  const rows = JSON.parse(JSON.stringify(vm.runInContext("(function(){var into=[];promptRows('lo_log',{me:{me:'[nested]'},INTERNAL_ID:2,FRIENDS_ACCESS_INSTANCE:{mt_log:[]}},'',into);return into;})()", context)));
  assert.deepEqual(rows, [{ name: "lo_log", type: "", value: "<object 2>" }], "a transpiler object is its instance, not the runtime's fields");
  assert.deepEqual([type("\\TYPE=%_T00006S00000000O0000000293"), type("\\CLASS=ZCL_A\\TYPE=TY_X"), type("Type TY_CONTEXT in ZIF_CALC_TYPES"), type("{O:initial}"), type("CHAR12")],
    ["", "ZCL_A=>TY_X", "ZIF_CALC_TYPES=>TY_CONTEXT", "", "CHAR12"]);
  vm.runInContext(part("function promptPlace(", "var PROMPT_SY="), context);
  const place = (cur, unitType) => vm.runInContext("promptPlace(" + JSON.stringify({ cur }) + "," + JSON.stringify({ unitType, label: "x" }) + ")", context);
  assert.deepEqual([place({ owner: "ZCL_X", name: "RUN" }, "METHOD"), place({ owner: "ZCL_X", name: "ZCL_X=>RUN" }, "METHOD"), place({ owner: "ZREP", name: "ZREP" }, "EVENT"), place({ owner: "ZREP", name: "CALC" }, "FORM")],
    ["ZCL_X=>RUN", "ZCL_X=>RUN", "ZREP", "FORM CALC"], "a transpiler run's method gets its class, a form its kind");
});
test("a live SAP recording keeps one session ID until a new run starts", () => {
  let next = 0;
  const context = vm.createContext({ INITIAL: { local: false }, flow: { nodes: {}, edges: {}, order: [] }, flowPath: [], maps: {},
    sessionId: null, crypto: { randomUUID: () => "session-" + ++next }, callerFrames: () => 0,
    unitOf: frame => ({ name: frame.program }), note: () => {}, picture: { ended: 0 }, autoSaveRecord() {} });
  vm.runInContext(part("function record(frames){", "/* The statements of the routine"), context);
  const frame = [{ program: "ZREP", line: 10, label: "ZREP" }];
  context.record(frame);
  const first = context.sessionId;
  context.record(frame);
  assert.equal(context.sessionId, first);
  context.flow = { nodes: {}, edges: {}, order: [] };
  context.record(frame);
  assert.equal(context.sessionId, "session-2");
});
test("the followed value read with the step is used without asking again", async () => {
  const asked = [];
  const context = vm.createContext({ flow: { timeline: [{ stack: [{ line: 46, program: "Z_CALC" }], cur: null }] },
    chosenValue: { name: "lv_total" }, sliceAt: () => null, autoSaveRecord() {},
    debug: (command, args) => { asked.push(command); return Promise.resolve({ variables: [{ name: "LV_TOTAL", value: "1" }] }); } });
  vm.runInContext(part("function readChosenValue(pre){", "function valueTrail(){"), context);
  await vm.runInContext('readChosenValue({ names: ["LV_TOTAL"], read: [{ name: "LV_TOTAL", value: "700.00", type: "P" }] })', context);
  assert.deepEqual(asked, []);
  assert.equal(context.flow.timeline[0].watch.value, "700.00");
  await vm.runInContext("readChosenValue(null)", context);
  assert.deepEqual(asked, ["vars"], "nothing read with the step: asked as before");
});

test("a recorded stop is a point the analyses start from: its object, the object's type and the line", () => {
  const local = ["C:", "TMP", "test.prog.abap"].join(String.fromCharCode(92));
  const context = vm.createContext({ flow: { timeline: [
    { at: { url: "/sap/bc/adt/oo/classes/zcl_calc_facade/source/main", line: 35 } },
    { at: { url: "/sap/bc/adt/programs/programs/zvertex_debug_lab/source/main", line: 15 } },
    { at: { url: local, line: 7 } },
    { at: { url: "c:/work/src/zcl_a.clas.abap", line: 3 } },
    { stack: [] }] } });
  vm.runInContext(part("function stopPoint(i){", "function openValueMenu("), context);
  const point = i => { const p = vm.runInContext("stopPoint(" + i + ")", context); return p && [p.name, p.objectType, p.line].join(" "); };
  assert.equal(point(0), "ZCL_CALC_FACADE CLAS 35");
  assert.equal(point(1), "ZVERTEX_DEBUG_LAB PROG 15");
  assert.equal(point(2), "TEST PROG 7");
  assert.equal(point(3), "ZCL_A CLAS 3");
  assert.equal(point(4), null, "a stop without a place starts nothing");
});

test("following a value with no path analysed analyses it from the breakpoint the record starts at", () => {
  const analysed = [];
  const start = { id: "b2", name: "ZLAB", objectType: "PROG", url: "zlab", line: 11, active: true };
  const context = vm.createContext({ chosenValue: null, followed: [], flowByValue: {}, staticFlow: null, slicePoints: null, sliceAsked: null, sliceFor: "",
    drawChosen() {}, drawVars() {}, paneOn: () => false, sdeOrigin() {}, notice() {}, norm: value => value, fetchSlice: () => Promise.resolve(),
    picture: { breakpoints: [{ id: "b1", name: "ZLAB", objectType: "PROG", url: "zlab", line: 3, active: true }, start] },
    flow: { timeline: [{ at: { url: "zlab", line: 11 } }] },
    analyzePath: point => { analysed.push(point.id); return Promise.resolve(); }, setTimeout: fn => fn() });
  vm.runInContext(part("var TWO_POINTS=", "/* The places the analysis says the chosen value can be changed"), context);
  vm.runInContext('chooseValue("ls_result-amount")', context);
  assert.deepEqual(analysed, ["b2"]);
  // A run made without breakpoints: from the record's first step, which stands for the point.
  const points = [];
  context.analyzePath = point => { points.push(point); return Promise.resolve(); };
  context.picture.breakpoints = [];
  context.flow.timeline = [{ at: { url: "c:/run/zlab.prog.abap", line: 11 }, stack: [{ program: "ZLAB" }] }];
  vm.runInContext('staticFlow = null; chooseValue("lv_x")', context);
  assert.equal(JSON.stringify(points.map(p => [p.id, p.name, p.objectType, p.line])), JSON.stringify([["record-start", "ZLAB", "PROG", 11]]));
  // No record and no breakpoint: nothing to start from, and it is said.
  const said = [];
  context.notice = text => said.push(text);
  context.flow.timeline = [];
  vm.runInContext('staticFlow = null; chooseValue("lv_y")', context);
  assert.equal(points.length, 1);
  assert.match(said.at(-1), /Analyze needs a recorded run, or a breakpoint where the flow starts/);
});

test("the formula's arrows move the player to the next or previous step a value of the formula was made at", () => {
  const replayed = [], notes = [];
  const link = (stop, within) => ({ getAttribute: () => String(stop), closest: selector => selector === "[hidden]" ? null : selector === within ? {} : null });
  const links = [link(7, ".rf-step"), link(2, ".rf-step"), link(7, ".rf-step"), link(4, ".rf-inline")];
  const context = vm.createContext({ replayAt: 5, stops: () => 10, notice: text => notes.push(text), replay: i => replayed.push(i),
    document: { body: { classList: { contains: name => name === "rf-optimized" } }, querySelectorAll: () => links } });
  vm.runInContext(page.slice(page.indexOf("function formulaStops(){"), page.indexOf('$("fprevstep").onclick')), context);
  assert.equal(JSON.stringify(vm.runInContext("formulaStops()", context)), "[2,7]", "the folded view's own names, once each, in order");
  vm.runInContext("formulaStep(1)", context);
  vm.runInContext("formulaStep(-1)", context);
  assert.deepEqual(replayed, [7, 2]);
  vm.runInContext("replayAt = 7; formulaStep(1)", context);
  assert.deepEqual(replayed, [7, 2]);
  assert.equal(notes.at(-1), "No later step of the formula.");
});

test("a run that ends with a value followed and no path analysed has the path analysed", () => {
  const analysed = [];
  const context = vm.createContext({ chosenValue: { name: "LS_RESULT-AMOUNT" }, staticFlow: null, notice() {}, norm: value => value, INITIAL: {},
    picture: { breakpoints: [] }, flow: { timeline: [{ at: { url: "c:/run/zlab.prog.abap", line: 11 }, stack: [{ program: "ZLAB" }] }] },
    analyzePath: point => { analysed.push(point.id + ":" + point.line); return Promise.resolve(); }, setTimeout: fn => fn() });
  vm.runInContext(part("var TWO_POINTS=", "function chooseValue(name){"), context);
  vm.runInContext("analyzeFollowed()", context);
  assert.deepEqual(analysed, ["record-start:11"]);
  vm.runInContext("staticFlow = {}; analyzeFollowed()", context);
  assert.deepEqual(analysed, ["record-start:11"], "a path already analysed is not analysed again");
});

test("ENDMETHOD and ENDSELECT are not drawn: the routine's frame and the SELECT show where they end", () => {
  const row = (line, text) => ({ name: "ZCL_X", type: "CLAS", line, aceLine: line, text, scope: "ZCL_X→RUN", location: "ZCL_X->RUN", source: "s", included: false });
  const sf = { name: "ZCL_X", point: { url: "/x", line: 1 }, sites: [], rows: [row(2, "SELECT a FROM t INTO @DATA(x) UP TO 1 ROWS."), row(3, "ENDSELECT."), row(4, "IF x = 1."), row(5, "ENDIF."), row(6, "ENDMETHOD.")] };
  for (const mode of ["steps", "logic"]) {
    const texts = flowGraph.build(sf, mode).bseFlow.nodes.filter(n => n.type === "operation").map(n => n.text);
    assert.deepEqual(texts.filter(t => /^END(METHOD|SELECT)/.test(t)), [], mode);
    assert.ok(texts.includes("ENDIF."), mode + ": ENDIF still closes its IF");
  }
});

test("values the formula shows red go to the assistant as potential bugs, with the reason the view gives", () => {
  const el = (cls, text, title, next) => ({ classList: { contains: c => c === cls }, textContent: text, title, nextElementSibling: next || null });
  const items = [el("rf-empty", "cs_context-tax_amount₁ (0)", "Read before it was set: the run sets cs_context-tax_amount later, at stop 125"),
    el("vx-empty", "LS_GEO-TAX_RATE", "Rate - the record holds only its initial value", { classList: { contains: c => c === "vx-value" }, textContent: " (0)" })];
  const context = vm.createContext({ MAX_CONTEXT: 150, $: () => ({ querySelectorAll: () => items }) });
  vm.runInContext(part("function redSuspects(){", "function drawFlowValueList") || part("function redSuspects(){", "var annotating=false"), context);
  const red = JSON.parse(JSON.stringify(vm.runInContext("redSuspects()", context)));
  assert.deepEqual(red, [
    { name: "cs_context-tax_amount₁", value: "0", why: "Read before it was set: the run sets cs_context-tax_amount later, at stop 125" },
    { name: "LS_GEO-TAX_RATE", value: "0", why: "the record holds only its initial value" }]);
  assert.match(page, /"## Suspects"/, "the assistant's text carries them");
});

test("a line of the source finds its recorded steps, a loop with SY-TABIX of each pass, and the code is searched", () => {
  const lines = ["LOOP AT lt INTO ls.", "  CALL METHOD zcl_a=>run", "    EXPORTING iv = ls-a.", "ENDLOOP.", "WRITE 'Run'."];
  const sy = (name, value) => [{ name: "SY", children: [{ name, value }] }];
  const at = (line, vars, url = "/a") => ({ at: { url, line }, vars });
  const timeline = [at(1, sy("SY-TABIX", 1)), at(2), at(2, undefined, "/b"), at(1, sy("SY", { TABIX: 2, INDEX: 0 })), at(2), at(4)];
  const context = vm.createContext({ flow: { timeline }, shown: { url: "/A", lines }, norm: url => url.toLowerCase(), replayStops: null });
  vm.runInContext(part("function statementRanges(", "function coveredLines(") + part("function codeMatches(", "/* The match as a range")
    + part("function stepsAt(", "function placeLineMenu("), context);
  assert.deepEqual([...context.stepsAt(2)], [1, 4]);
  assert.deepEqual([...context.stepsAt(3)], [1, 4], "a later line of the statement leads to the same steps");
  assert.deepEqual([...context.stepsAt(5)], [], "a statement that did not run has none");
  assert.deepEqual({ ...context.loopFields([1, 4]) }, { 1: "SY-TABIX 1", 4: "SY-TABIX 2 · SY-INDEX 0" });
  context.replayStops = [0, 4];
  assert.deepEqual([...context.stepsAt(2)], [4], "a step the slider leaves out is not offered");
  assert.deepEqual(JSON.parse(JSON.stringify(context.codeMatches(lines, "RUN"))), [{ line: 2, from: 21, to: 24 }, { line: 5, from: 7, to: 10 }]);
  assert.equal(context.codeMatches(lines, "").length, 0);
});
