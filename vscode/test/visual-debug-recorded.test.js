"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("Formula previews use the values at the SELECT stop and render rows below its caption", async () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const code = page.slice(page.indexOf("let selectPreviewRun"), page.indexOf('document.addEventListener("bse:formula-visible"'));
  const element = () => ({ children: [], append(...children) { this.children.push(...children); } });
  const row = () => ({ ...element(), insertCell() { const cell = element(); this.append(cell); return cell; } });
  const header = row(), body = { ...element(), insertRow() { const child = row(); this.append(child); return child; } };
  const table = { createTHead: () => ({ insertRow: () => header }), createTBody: () => body };
  const slot = { ...element(), hidden: true, dataset: { selectPreview: "SELECT SINGLE * FROM t WHERE k = @key INTO @row.",
    source: "vertex-source:/class", location: "ZCL_TEST→READ", line: "10" } };
  const steps = [{ url: "/sap/class", location: "ZCL_TEST=>READ", line: 10 },
    { url: "/sap/class", location: "ZCL_TEST=>READ", line: 10 }];
  const timeline = ["one", "two"].map(value => ({ vars: [{ name: "Parameters", children: [{ name: "KEY", value }] }] }));
  const context = { $: () => ({ querySelectorAll: () => [slot] }), INITIAL: {}, sdeOrigin() {},
    recordSteps: () => steps, replayAt: 0, flow: { timeline }, norm: source => source,
    document: { createElement: tag => tag === "table" ? table : element() },
    askOrigin({ selectPreview }) {
      assert.equal(selectPreview.mode, "static");
      assert.equal(selectPreview.values.KEY, "one");
      return Promise.resolve({ columns: ["K"], rows: [{ K: "one" }], sql: "SELECT * FROM t WHERE k = 'one'", dropped: ["region = @region"] });
    },
  };
  vm.runInNewContext(code + "\nloadSelectPreviews();", context);
  await new Promise(setImmediate);
  assert.equal(slot.hidden, false);
  assert.equal(slot.children[0].textContent, "Current SAP data");
  assert.match(slot.children[1].textContent, /omitted filters.*region = @region/);
  assert.equal(slot.children[2], table);
  assert.equal(header.children[0].textContent, "K");
  assert.equal(body.children[0].children[0].textContent, "one");
});

test("History SELECT takes the entry parameter and watched fields from earlier stops", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const start = html.indexOf("function selectPreviewValues(");
  const resolve = vm.runInNewContext(html.slice(start, html.indexOf("function loadSelectPreviews(", start)) + "\nselectPreviewValues");
  const frame = { owner: "ZREPORT", name: "READ_SHIPMENT" };
  const timeline = [
    { cur: { owner: "ZREPORT", name: "START-OF-SELECTION" }, stack: [{}], vars: [
      { name: "Globals", children: [{ name: "P_SCENARIO", value: "CLEAN" }] },
    ] },
    { cur: frame, stack: [{}, {}], vars: [
      { name: "Parameters", children: [{ name: "IV_SCENARIO", value: "CLEAN" }] },
    ], varsDelta: true },
    { cur: frame, stack: [{}, {}], watch: { read: [{ name: "CS_CONTEXT-PRICING_DATE", value: "20260901" }] } },
    { cur: { owner: "ZOTHER", name: "CALCULATE" }, stack: [{}, {}, {}], vars: [
      { name: "Parameters", children: [{ name: "IV_SCENARIO", value: "OTHER" }] },
    ] },
    { cur: frame, stack: [{}, {}], vars: [], varsDelta: true },
    { cur: { owner: "ZREPORT", name: "START-OF-SELECTION" }, stack: [{}] },
    { cur: frame, stack: [{}, {}], vars: [], varsDelta: true },
  ];
  assert.deepEqual({ ...resolve(timeline, 4) }, { P_SCENARIO: "CLEAN", IV_SCENARIO: "CLEAN", "CS_CONTEXT-PRICING_DATE": "20260901" });
  assert.equal(resolve(timeline, 6)["CS_CONTEXT-PRICING_DATE"], undefined);
});

test("recorded Expression keeps its view controls in the visible toolbar", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const join = html.slice(html.indexOf("function joinToolbars(){"), html.indexOf("function openRecordFlow(){"));
  assert.match(join, /row\.insertBefore\(\$\("fexpressionmodes"\),end\)/);
  assert.match(join, /row\.insertBefore\(\$\("foptimized"\),end\)/);
  assert.match(join, /row\.insertBefore\(\$\("fstepnav"\),end\)/);
  assert.match(join, /row\.insertBefore\(\$\("fvalues"\),end\)/);
  assert.match(html, /id="fexpressionmodes" class="vertex-segment-toggle"/);
  assert.match(html, /id="fanalysis" class="active"/);
  assert.match(html, /id="frecorded"/);
  assert.match(html, /id="foptimized"/);
});

test("With values appears only when a calculation recorded values", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const source = html.slice(html.indexOf("function withRecordFormula(data,source){"), html.indexOf('$("fvalues").onclick=', html.indexOf("function withRecordFormula(data,source){")));
  const controls = { fvalues: { hidden: false, classList: { contains: () => true } }, fexpressionmodes: {}, foptimized: {}, fstepnav: {} };
  const context = { $: id => controls[id], chosenValue: { name: "A" }, flow: { timeline: [] }, staticFlow: null,
    sdeOrigin() {}, expressionModes() {}, recordSteps: () => [] };
  vm.runInNewContext(source, context);
  await context.withRecordFormula({ panes: {} }, "recorded");
  assert.equal(controls.fvalues.hidden, true, "analysis alone has no recorded values");
  context.flow.timeline = [{}];
  context.recordSteps = () => [{ url: "", line: 1, location: "Z" }];
  context.texts = {}; context.norm = x => x; context.INITIAL = { local: true };
  context.localEnded = false; context.replayAt = null;
  context.askOrigin = () => Promise.resolve({ formula: { nodes: [{ id: "n" }], edges: [] }, panes: { formula: "f", expression: "e" }, hasValues: false });
  await context.withRecordFormula({ panes: {} }, "recorded");
  assert.equal(controls.fvalues.hidden, true, "steps without values keep it hidden");
  context.askOrigin = () => Promise.resolve({ formula: { nodes: [{ id: "n" }], edges: [] }, panes: { formula: "f", expression: "e" }, hasValues: true });
  await context.withRecordFormula({ panes: {} }, "recorded");
  assert.equal(controls.fvalues.hidden, false, "recorded values reveal it");
});

test("Static and History switch FLOW, Formula and Expression together", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  assert.match(html, /<button id="frecorded"[^>]*>History<\/button><\/span><button id="foptimized" class="vertex-toggle"/);
  const read = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
  const classes = new Set(), draws = [];
  const controls = Object.fromEntries(["fanalysis", "frecorded", "fexpressionmodes", "fstepnav", "fvalues", "foptimized"].map(id => [
    id, { classList: { toggle(_name, active) { this.active = active; } } },
  ]));
  const context = {
    $: id => controls[id], document: { body: { classList: { toggle(name, on) { on ? classes.add(name) : classes.delete(name); } } } },
    staticFlow: {}, flow: { timeline: [{}] }, chosenValue: { name: "X" }, INITIAL: { local: false }, showSapStandard: true,
    texts: {}, norm: value => value, replayAt: null, sdeOrigin() {},
    recordSteps: () => [{ url: "", values: { X: 1 } }],
    staticFlowGraph: mode => ({ mode, bseFlow: "static calls", formula: { nodes: [{ id: "static" }] }, panes: { formula: "static formula", expression: "static expression" } }),
    sharedFlowGraph: mode => ({ mode, bseFlow: "recorded calls" }),
    askOrigin: () => Promise.resolve({ hasValues: true, formula: { nodes: [{ id: "history" }], edges: [] },
      panes: { formula: "recorded formula", expression: "recorded expression" } }),
  };
  vm.createContext(context);
  vm.runInContext(read("function withRecordFormula", '$("fvalues").onclick=') +
    read("function expressionModes", "/* Through the history by the formula:") +
    read("function buildReading", "window.vertexFlowReading=") +
    read('$("frecorded").onclick=', '$("foptimized").onclick='), context);
  context.showFlow = () => {
    const source = context.syncFlowSource();
    draws.push(context.withRecordFormula(context.buildReading("methods", false, source), source));
  };
  controls.fanalysis.onclick();
  const analysis = await draws.at(-1);
  assert.equal(analysis.bseFlow, "static calls");
  assert.equal(analysis.panes.formula, "static formula");
  assert.equal(analysis.panes.expression, "static expression");
  assert.equal(analysis.formula.nodes[0].id, "static");
  controls.frecorded.onclick();
  const history = await draws.at(-1);
  assert.equal(history.bseFlow, "recorded calls");
  assert.equal(history.panes.formula, "recorded formula");
  assert.equal(history.panes.expression, "recorded expression");
  assert.equal(history.formula.nodes[0].id, "history");
  assert.equal(classes.has("rf-recorded"), true);
  controls.fanalysis.onclick();
  assert.equal((await draws.at(-1)).bseFlow, "static calls");
  assert.equal(classes.has("rf-recorded"), false);
  context.staticFlow = null;
  assert.equal(context.syncFlowSource(), "recorded");
  assert.equal(controls.fanalysis.disabled, true);
  context.staticFlow = {};
  context.flow.timeline = [];
  assert.equal(context.syncFlowSource(), "analysis");
  assert.equal(controls.frecorded.disabled, true);
});

const helpers = html => ["function poolName(program){", "function recordedUnitKey(owner,unit){"].map(start =>
  html.slice(html.indexOf(start), html.indexOf("\n", html.indexOf(start)))).join("\n") + "\n";

test("a SAP recording snapshots the initial stop before stepping", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("function runVisual(){");
  const next = html.indexOf("function next(){", start);
  assert.ok(start >= 0 && next > start);
  const begin = html.slice(start, next);
  assert.match(begin, /record\(picture\.stopped\.frames\);s\.valueDue=!!chosenValue;s\.snapDue=!INITIAL\.local/);
  const snapshot = html.indexOf('if(s.snapDue&&!s.stop)', next);
  const step = html.indexOf('debug("step",{kind:"into"', next);
  assert.ok(snapshot > next && snapshot < step, "the initial scope read completes before the first step");
});

test("recorded structures expand, and a table opens in the grid instead of a tree", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("var recordedOpen={};");
  const end = html.indexOf("function drawRecordedVars(i){", start);
  assert.ok(start >= 0 && end > start);
  const rows = [];
  const document = {
    createElement(tag) {
      return { tag, children: [], style: {}, appendChild(child) { this.children.push(child); },
        set textContent(value) { this.text = value; }, get textContent() { return this.text; } };
    },
    createTextNode(text) { return { text }; }
  };
  const context = { document, INITIAL: { local: false }, replayAt: 0, drawRecordedVars() {}, chosenValue: null, openValueMenu() {}, watchOnDoubleClick() {} };
  vm.runInNewContext(helpers(html) + html.slice(start, end), context);
  const table = { appendChild(row) { rows.push(row); } };
  const structure = { amount: 9, currency: "EUR" };
  context.drawRecordedTree(table, "result", structure, 0, "result");
  assert.equal(rows.length, 1);
  rows[0].children[0].children[0].onclick();
  context.drawRecordedTree(table, "result", structure, 0, "result");
  assert.equal(rows.length, 4);
  const opened = [];
  context.openRecordedGrid = (key, name, value) => opened.push([key, name, value.length]);
  context.recordedOpen["Locals/lines"] = true;
  context.drawRecordedTree(table, "lines", Array.from({ length: 1000 }, (_, i) => ({ amount: i })), 0, "Locals/lines");
  assert.equal(rows.length, 5, "one row, whatever the table holds");
  const link = rows.at(-1).children[2].children[0];
  assert.equal(link.textContent, "1000 rows");
  link.onclick();
  assert.deepEqual(opened, [["Locals/lines", "lines", 1000]]);
});

test("local recorded structures are closed until opened by a click", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("var recordedOpen={};");
  const end = html.indexOf("function drawRecordedVars(i){", start);
  const rows = [];
  const document = { createElement(tag) { return { tag, children: [], style: {}, appendChild(child) { this.children.push(child); },
    set textContent(value) { this.text = value; }, get textContent() { return this.text; } }; },
    createTextNode(text) { return { text }; } };
  const context = { document, INITIAL: { local: true }, replayAt: 0, drawRecordedVars() {}, chosenValue: null, openValueMenu() {}, watchOnDoubleClick() {} };
  vm.runInNewContext(html.slice(start, end), context);
  const table = { appendChild(row) { rows.push(row); } };
  context.drawRecordedTree(table, "ls_result", { amount: 12, currency: "EUR" }, 0, "Locals/ls_result");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].children[0].children[0].textContent, ">");
  rows[0].children[0].children[0].onclick();
  rows.length = 0;
  context.drawRecordedTree(table, "ls_result", { amount: 12, currency: "EUR" }, 0, "Locals/ls_result");
  assert.equal(rows.length, 3);
});

test("local recorded steps populate the step log", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("var steplog={rows:[],ended:null,closed:false}");
  const end = html.indexOf("function drawLog(){", start);
  const context = { INITIAL: { local: true }, showSapStandard:false, isSapStandard:()=>false, flow: { timeline: [
    { cur: { owner: "ZREPORT" }, at: { url: "report.abap", line: 10 }, stack: [{}] },
    { cur: { owner: "ZCL_CALC" }, at: { url: "calc.abap", line: 3 }, stack: [{}, {}] }
  ] }, texts: { "report.abap": Array(9).fill("").concat("DATA(lv_x) = 1."),
    "calc.abap": ["", "", "rv_result = lv_x."] }, norm: value => value, logFilter: "" };
  vm.runInNewContext(html.slice(start, end), context);
  assert.equal(context.allLogRows().length, 2);
  assert.equal(context.shownRows()[1].detail, "rv_result = lv_x.");
  context.logFilter = "ZCL_CALC";
  assert.equal(context.shownRows().length, 1);
});

test("fast replay reveals only the final source after the slider settles", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("var revealTimer=null;");
  const end = html.indexOf("function showStop(i){", start);
  const timers = new Map(), revealed = [];
  let next = 0;
  const context = { INITIAL: { local: true }, flow: {}, document: { body: { classList: { contains: () => true } } }, playing: null,
    sdeReveal: frame => revealed.push(frame),
    setTimeout: fn => { const id = ++next; timers.set(id, fn); return id; },
    clearTimeout: id => timers.delete(id) };
  vm.runInNewContext(html.slice(start, end), context);
  const stop = line => ({ at: { url: "report.abap", line }, stack: [{ program: "ZREPORT" }] });
  context.revealInEditor(stop(15));
  context.revealInEditor(stop(10));
  assert.equal(timers.size, 1);
  for (const [id, fn] of timers) { timers.delete(id); fn(); }
  assert.equal(revealed.length, 1);
  assert.equal(revealed[0].line, 10);
  context.playing = {};
  context.revealInEditor(stop(20));
  assert.equal(timers.size, 0, "automatic playback does not queue another source change");
});

test("a completed value slice redraws BSE and formula after an earlier render", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("var flowBusy=false,flowAgain=false,flowDone=null;");
  const end = html.indexOf("/* History derives", start);
  let version = 1, releaseFirst, active = 0, maxActive = 0;
  const drawn = [], element = () => ({ classList: { toggle() {} }, hidden: false });
  const context = { flow: { timeline: [{ at: { url: "report.abap" } }] }, staticFlow: null,
    texts: { "report.abap": ["REPORT zreport."] }, norm: value => value, paneOn: () => true,
    $: element, flowGrouping: "classes", flowMode: "logic", loadMermaid: () => Promise.resolve(), loadFlowGraph: async () => {},
    initializeFlowMermaid() {}, syncFlowSource: () => "recorded", buildReading: () => ({ version, bseFlow: {}, maxStack: 1 }),
    withRecordFormula: data => { active++; maxActive = Math.max(maxActive, active);
      return (data.version === 1 ? new Promise(resolve => { releaseFirst = resolve; }) : Promise.resolve(data))
        .then(answer => { active--; return answer; }); },
    document: { body: { classList: { add() {} } } },
    window: { vertexFlow: { redraw: data => drawn.push(data.version) } },
    openRecordFlow() {}, markNow() {}, failed: error => { throw error; } };
  vm.runInNewContext(html.slice(start, end), context);
  const first = context.showFlow();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(releaseFirst);
  version = 2;
  context.showFlow();
  releaseFirst({ version: 1, bseFlow: {}, maxStack: 1 });
  await first;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(maxActive, 1);
  assert.equal(drawn.at(-1), 2, "the value and slice available after the first render win");
});

test("Follow opens the completed BSE only after its flow has rendered", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("function fetchSlice(){");
  const end = html.indexOf("function pointsFromBse(){", start);
  let finishRender, clicked = false, rendered = false;
  const bse = { classList: { contains: () => false }, click: () => { clicked = true; assert.equal(rendered, true); } };
  const context = { chosenValue: { name: "LS_RESULT-AMOUNT" }, bseAfterFollow: true,
    sliceFor: "", sliceAsked: null, sliceSeq: 0, sliceAnswers: {},
    slicePoints: null, sdeOrigin() {}, originLine: () => 16,
    object: { name: "ZVERTEX_DEBUG_LAB", type: "PROG" }, notice() {},
    askOrigin: () => Promise.resolve({ points: [{ name: "ZVERTEX_DEBUG_LAB", line: 15 }] }),
    flow: { timeline: [{}] }, sliceStops: () => ({ 0: true }),
    drawChosen() {}, publishDebugContext() {}, paneOn: id => id === "flowpane", staticFlow: null,
    showFlow: () => new Promise(resolve => { finishRender = () => { rendered = true; resolve(); }; }),
    document: { querySelector: () => bse } };
  vm.runInNewContext(html.slice(start, end), context);
  const answer = context.fetchSlice();
  for (let i = 0; i < 10 && !finishRender; i++) await Promise.resolve();
  assert.ok(finishRender);
  assert.equal(clicked, false);
  finishRender();
  await answer;
  assert.equal(clicked, true);
});

test("a recorded result supplies Expression even when the static path has an empty one", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("function withRecordFormula(data,source){");
  const end = html.indexOf('$("fvalues").onclick=', start);
  const context = { chosenValue: { name: "LS_RESULT-AMOUNT" }, flow: { timeline: [{}] },
    $: () => ({ hidden: false, classList: { contains: () => true } }), expressionModes() {}, sdeOrigin() {},
    recordSteps: () => [{ url: "report.abap", line: 15, location: "REPORT=>START", values: {} }],
    texts: { "report.abap": ["REPORT report."] }, norm: value => value, replayAt: null,
    INITIAL: { local: true }, localEnded: true, picture: {}, notice() {},
    askOrigin: request => Promise.resolve(request.recordFormula ? { hasValues: true,
      formula: { nodes: [{ id: "result", text: "amount", label: "amount = 42" }], edges: [], maxLevel: 0 },
      panes: { formula: "recorded formula", expression: "recorded expression" } } : { panes: { expression: "" } }) };
  vm.runInNewContext(html.slice(start, end), context);
  const result = await context.withRecordFormula({ panes: { formula: "static formula", expression: "" } }, "recorded");
  assert.equal(result.panes.formula, "recorded formula");
  assert.equal(result.panes.expression, "recorded expression");
});

test("recorded SY values obey the SYST switch", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("/* Whether a recorded value is initial");
  const end = html.indexOf("/* One stop into the record", start);
  const element = tag => ({ tag, children: [], appendChild(child) { this.children.push(child); },
    set textContent(value) { this.text = value; if (value === "") this.children = []; }, get textContent() { return this.text; } });
  const box = element("div");
  let systOn = false;
  const context = { document: { createElement: element }, $: id => id === "vars" ? box
    : { value: "", classList: { contains: () => id !== "syst" || systOn } }, INITIAL: { local: true },
    flow: { timeline: [{ cur: { owner: "ZREPORT", name: "START" }, vars: [
      { name: "Locals", children: [{ name: "X", value: 1 }] },
      { name: "SY", children: [{ name: "SY-SUBRC", value: 0 }] }
    ] }] }, groupOn: () => true, drawRecordedTree() {} };
  vm.runInNewContext(html.slice(start, end), context);
  context.drawRecordedVars(0);
  assert.equal(box.children[0].children.length, 1);
  systOn = true;
  context.drawRecordedVars(0);
  assert.equal(box.children[0].children.length, 2);
});

test("a delayed empty restore does not erase a newer recorded run", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("function localResult(result){");
  const end = html.indexOf("/* Run in SAP:", start);
  const existing = { timeline: [{ at: { line: 16 } }] };
  const context = { picture: { traceLength: 1 }, flow: existing, document: { body: { classList: { contains: () => false } } },
    $: () => ({ hidden: false, childNodes: [] }) };
  vm.runInNewContext(html.slice(start, end), context);
  context.localResult({ trace: [] });
  assert.equal(context.flow, existing);
});

test("a recorded run restores after a failed interim picture draw", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("var localRestorePending=false;");
  const end = html.indexOf("/* ---------- the window's parts list", start);
  const restored = [];
  const context = { INITIAL: { local: true }, localFetching: false, series: null, replayAt: null,
    picture: {}, flow: { timeline: [] }, JSON, debug: () => Promise.resolve({ trace: [{ line: 16 }] }),
    localResult: result => restored.push(result.trace[0].line), apply: () => { throw new Error("interim variables"); },
    failed: () => {} };
  vm.runInNewContext(html.slice(start, end), context);
  context.sdeDebugEvent('{"traceLength":1}');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(restored, [16]);
});

test("class diagram includes callers from the recorded ABAP stack", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("function callGraph(byOwner){");
  const end = html.indexOf("/* Where the chosen value changed", start);
  assert.ok(start >= 0 && end > start);
  const timeline = [{ cur: { owner: "ZCL_PRICE_ROAD", name: "CALCULATE_BASE" },
    at: { url: "road.abap", line: 20 }, stack: [
      { program: "ZCL_PRICE_ROAD", unit: "CALCULATE_BASE", line: 20 },
      { program: "ZCL_CALC_FACADE", unit: "RUN", line: 31 },
      { program: "ZVERTEX_DEBUG_LAB", unit: "ZVERTEX_DEBUG_LAB", line: 19 }
    ] }];
  const context = { flow: { timeline } };
  vm.runInNewContext(helpers(html) + html.slice(start, end), context);
  const graph = context.callGraph(true);
  assert.deepEqual(Array.from(graph.order), ["ZVERTEX_DEBUG_LAB", "ZCL_CALC_FACADE", "ZCL_PRICE_ROAD"]);
  assert.ok(graph.edges["ZVERTEX_DEBUG_LAB>ZCL_CALC_FACADE"]);
  assert.ok(graph.edges["ZCL_CALC_FACADE>ZCL_PRICE_ROAD"]);
});

test("statement diagram connects nested routines of the same class", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "latin1");
  const start = html.indexOf("function stepFlow(){");
  const end = html.indexOf("/* The running block, green", start);
  assert.ok(start >= 0 && end > start);
  const frame = (program, unit, line) => ({ program, unit, include: program, line, url: program + ".abap" });
  const root = frame("ZREPORT", "ZREPORT", 5);
  const run = frame("ZCL_FACADE", "RUN", 15);
  const nested = frame("ZCL_FACADE", "MODIFIER_FOR", 25);
  const timeline = [
    { stack: [root], cur: { owner: root.program, name: root.unit }, at: { url: root.url, line: root.line } },
    { stack: [nested, run, root], cur: { owner: nested.program, name: nested.unit }, at: { url: nested.url, line: nested.line } }
  ];
  const context = { flow: { timeline }, stepKey: t => t.cur.owner + "=>" + t.cur.name + ":" + t.at.line,
    stepText: f => f.program + ":" + f.line, shapeIn: () => null, closesBlock: () => false };
  vm.runInNewContext(helpers(html) + html.slice(start, end), context);
  const graph = context.stepFlow();
  // RUN is entered from the recorded statement that called it.
  assert.ok(graph.edges["ZREPORT=>ZREPORT:5>m|ZCL_FACADE=>RUN"]);
  assert.ok(graph.edges["m|ZCL_FACADE=>RUN>m|ZCL_FACADE=>MODIFIER_FOR"]);
  assert.ok(graph.edges["m|ZCL_FACADE=>MODIFIER_FOR>ZCL_FACADE=>MODIFIER_FOR:25"]);
});

test("SY-SUBRC read after a SELECT is kept with the SELECT's stop and reaches the formula's steps", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const part = (from, to) => { const text = html.replace(/\r\n/g, "\n"); return text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from))); };
  const context = { flow: { timeline: [{ at: { url: "z.abap", line: 2 }, stack: [{ program: "Z" }], cur: { owner: "Z", name: "RUN" } }, { at: { url: "z.abap", line: 3 }, stack: [{ program: "Z" }], cur: { owner: "Z", name: "RUN" } }] },
    asked: null, autoSaveRecord() {}, debug(command, args) { context.asked = [command, args]; return Promise.resolve({ variables: [{ name: "SY-SUBRC", value: "4 " }] }); } };
  vm.runInNewContext(part("function readSubrc(index){", "\n}\n") + "\n}\n" + part("function recordSteps(){", "function withRecordFormula(data,source){"), context);
  await context.readSubrc(0);
  assert.equal(JSON.stringify(context.asked), JSON.stringify(["vars", { names: ["SY-SUBRC"] }]));
  assert.equal(context.flow.timeline[0].subrc, "4");
  assert.equal(context.recordSteps()[0].subrc, "4");
  assert.equal(context.recordSteps()[1].subrc, undefined);
});

test("a name of the analysis's formula the record gives no value for, or only an initial one, is red", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const element = full => { const classes = new Set(); return { dataset: { full, location: "" }, title: "Open", classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name), has: name => classes.has(name) }, after() {} }; };
  const names = [element("WEIGHT_KG"), element("TAX_RATE"), element("PRICE")];
  const box = { querySelectorAll: selector => selector === "[data-full]" ? names : [] };
  const context = { $: id => id === "bse-workspace" ? box : { classList: { contains: () => false } }, flow: { timeline: [{}] }, replayAt: null, chosenValue: null,
    recordSteps: () => [{ location: "", values: { WEIGHT_KG: "0", PRICE: "5.42" } }], drawFlowValueList() {}, publishDebugContext() {}, valueObserver: { takeRecords() {} } };
  vm.runInNewContext(html.slice(html.indexOf("function recordedValue(full,location,steps,upto){"), html.indexOf("/* The values followed, also at the left")) +
    html.slice(html.indexOf("function annotateValues(){"), html.indexOf("var annotating=false,annotateTimer=null;")), context);
  context.annotateValues();
  assert.equal(names[0].classList.has("vx-empty"), true);
  assert.match(names[0].title, /only its initial value/);
  assert.equal(names[1].classList.has("vx-empty"), true);
  assert.match(names[1].title, /holds no value for it/);
  assert.equal(names[2].classList.has("vx-empty"), false);
  assert.equal(names[2].title, "Open");
});

test("a record whose sources were never shown has them read before its formula is built", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const source = html.slice(html.indexOf("function withRecordFormula(data,source){"), html.indexOf('$("fvalues").onclick=', html.indexOf("function withRecordFormula(data,source){")));
  const texts = {}, asked = [];
  const controls = { fvalues: { hidden: false, classList: { contains: () => true } }, fexpressionmodes: { hidden: true }, fstepnav: { hidden: true }, fanalysis: { classList: { contains: () => false } }, frecorded: {}, foptimized: {} };
  const context = { $: id => controls[id], chosenValue: { name: "LV_X" }, flow: { timeline: [{}] }, sdeOrigin() {}, texts, norm: x => x,
    recordSteps: () => [{ url: "zcl_c.abap", line: 3, location: "ZCL_C" }], INITIAL: { local: true }, localEnded: false, picture: {}, replayAt: null,
    stepSources: () => { texts["zcl_c.abap"] = ["CLASS zcl_c.", "", "lv_x = 1."]; return Promise.resolve(); }, expressionModes() {},
    askOrigin: request => { asked.push(request.recordFormula && request.recordFormula.sources); return Promise.resolve(null); } };
  vm.runInNewContext(source, context);
  await context.withRecordFormula({ panes: {} }, "recorded");
  assert.equal(asked.length, 1);
  assert.equal(asked[0]["zcl_c.abap"], "CLASS zcl_c.\n\nlv_x = 1.");
});

test("With values updates annotations without replacing the current view", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const handler = html.split("\n").find(line => line.startsWith('$("fvalues").onclick='));
  const button = { classList: new Set(["on"]) };
  const states = [];
  const context = {
    $: () => button,
    document: { body: { classList: { toggle: (name, on) => states.push(on) } } },
    annotateValues: () => states.push("annotations"),
    window: { vertexFlow: { refreshFormulaDiagram: () => states.push("diagram") } }
  };
  button.classList.toggle = name => button.classList.has(name) ? button.classList.delete(name) : button.classList.add(name);
  button.classList.contains = name => button.classList.has(name);
  vm.runInNewContext(handler, context);
  button.onclick();
  button.onclick();
  assert.deepEqual(states, [false, "annotations", "diagram", true, "annotations", "diagram"]);
});

test("A SAP GUI recording names its source as CLASS=>METHOD, never by its address", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8");
  const start = html.indexOf("function recordedName("), end = html.indexOf("var recordCreated=", start);
  const shown = [], address = include => "vertex-source:/mcp/" + encodeURIComponent(include);
  const context = { flow: { timeline: [] }, markNow() {}, drawStack() {}, syncVarSwitches() {}, drawRecordedVars() {}, revealInEditor() {},
    show: (url, name) => { shown.push(name); return new Promise(() => {}); } };
  vm.runInNewContext(html.slice(start, end), context);
  const stop = (url, unit) => ({ at: { url, line: 1 }, stack: [{ unit }] });
  context.flow.timeline = [
    stop(address("ZCL_CALC_FACADE===============CM002"), "RUN"),
    stop(address("ZCL_ABCDEFGHIJKLMNOPQRSTUVWXYZCM001"), "ZIF_A~APPLY"),
    stop(address("ZCL_CALC_FACADE===============CCIMP"), "RUN"),
    stop(address("ZVERTEX_DEBUG_LAB"), "START-OF-SELECTION"),
    stop("/sap/bc/adt/programs/programs/zrep/source/main", "START-OF-SELECTION"),
  ];
  context.flow.timeline.forEach((_, index) => context.showStop(index));
  assert.deepEqual(shown, ["ZCL_CALC_FACADE=>RUN", "ZCL_ABCDEFGHIJKLMNOPQRSTUVWXYZ=>ZIF_A~APPLY", "ZCL_CALC_FACADE CCIMP", "ZVERTEX_DEBUG_LAB", null]);
});

test("a structure recorded field by field is one row, marked only where a field changed", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "visual-debug.html"), "utf8").replace(/\r\n/g, "\n");
  const start = html.indexOf("/* Whether a recorded value is initial"), end = html.indexOf("/* One stop into the record", start);
  const routine = html.indexOf("function watchRoutine("), element = () => ({ appendChild() {} }), rows = [];
  const stop = b => ({ cur: { owner: "ZCL_A", name: "RUN" }, stack: [{}], vars: [{ name: "Recorded values",
    children: [["LV", "1"], ["LS-A", "5"], ["LS-B", b]].map(([name, value]) => ({ name, value })) }] });
  const context = { document: { createElement: element }, INITIAL: {}, groupOn: () => true, initial: () => false,
    $: id => id === "vars" ? element() : { value: "", classList: { contains: () => false } }, flow: { timeline: [stop("7"), stop("8")] } };
  vm.runInNewContext(html.slice(routine, html.indexOf("\n", routine)) + html.slice(start, end), context);
  context.drawRecordedTree = (table, name, value, depth, key, changed, before) => rows.push([name, value, changed, before]);
  context.drawRecordedVars(1);
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [["LV", "1", false, null], ["LS", { A: "5", B: "8" }, true, { A: "5", B: "7" }]].map(r => r[3] === null ? r.slice(0, 3).concat([null]) : r));
});
