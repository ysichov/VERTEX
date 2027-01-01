"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const history = require("../sap-debug-history");
const importer = require("../smart-debugger-json");

const pool = "ZCL_PRICE".padEnd(30, "=");
const source = ["CLASS zcl_price IMPLEMENTATION.", "  METHOD calc.", "    lt = read( ).", "    SELECT SINGLE a FROM t INTO ls-amount.", "    IF sy-subrc = 0.",
  "    gv = ls-amount.", "  ENDMETHOD.", "  METHOD read.", "    rt = VALUE #( ( id = 1 ) ).", "  ENDMETHOD.", "ENDCLASS."].join("\n");
const stop = (STEP, ACTIVATION, STACKLEVEL, LINE, CODE) => ({ STEP, ACTIVATION, STACKLEVEL, LINE, CODE, EVENTTYPE: "METHOD",
  EVENTNAME: ACTIVATION === 1 ? "CALC" : "READ", PROGRAM: pool + "CP", INCLUDE: pool + (ACTIVATION === 1 ? "CM001" : "CM002") });
const change = (STEP, NAME, SCOPE, VALUE, REMOVED = "") => ({ STEP, NAME, SCOPE, INSTANCE: "", VALUE: JSON.stringify(VALUE), REMOVED });
const run = () => ({ SESSION: { FORMAT: "ace-session/1", SYSTEM: "A4H", CLIENT: "001",
  STEPS: [stop(1, 1, 10, 2, "    lt = read( )."), stop(2, 2, 11, 2, "    rt = VALUE #( ( id = 1 ) )."), stop(3, 2, 11, 3, "  ENDMETHOD."),
    stop(4, 1, 10, 3, "    SELECT SINGLE a FROM t INTO ls-amount."), stop(5, 1, 10, 4, "    IF sy-subrc = 0."), stop(6, 1, 10, 5, "    gv = ls-amount."), stop(7, 1, 10, 6, "  ENDMETHOD.")],
  CHANGES: [change(1, "IV_DATE", "IMP", "2026-10-01"), change(1, "LS", "LOCAL", { AMOUNT: "", UNIT: "" }), change(1, "LS-AMOUNT", "LOCAL", ""), change(1, "LS-UNIT", "LOCAL", ""),
    change(1, "LT", "LOCAL", []), change(1, "GV", "GLOBAL", "5"), change(1, "SYST-SUBRC", "SYST", 4), change(2, "RT", "EXP", []), change(2, "SYST-SUBRC", "SYST", 4),
    change(3, "RT", "EXP", [{ ID: 1 }]), change(4, "LT", "LOCAL", [{ ID: 1 }]), change(5, "LS-AMOUNT", "LOCAL", "1100"), change(5, "SYST-SUBRC", "SYST", 0),
    change(7, "GV", "GLOBAL", "1100"), change(7, "LT", "LOCAL", null, "X")] } });

async function replayOf(data, readSource) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-smd-json-"));
  try {
    const result = await importer.importSession(folder, importer.parse(JSON.stringify(data)), readSource);
    return { result, record: history.load(history.list(folder)[0].file), again: await importer.importSession(folder, importer.parse(JSON.stringify(data)), readSource), count: history.list(folder).length };
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

function page(record) {
  const html = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
  const cut = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
  const context = { flow: { timeline: record.timeline }, replayAt: 0, INITIAL: {} };
  vm.createContext(context);
  vm.runInContext(cut("function watchText(", "/* A watched name") + cut("function watchRoutine(", "/* The first recorded stop") + cut("function watchNews(", "/* The watches of a run in SAP")
    + cut("function recordSteps(", "function withRecordFormula("), context);
  const plain = value => JSON.parse(JSON.stringify(value));
  return { found: (name, when = "") => plain(context.watchNews([{ name, when }])).map(index => index + 1), steps: plain(context.recordSteps()) };
}

test("Watch finds the changes of an imported Smart Debugger run, by field, table, global and SY", async () => {
  const { record } = await replayOf(run(), async () => source);
  const { found, steps } = page(record);
  assert.deepEqual(found("LS-AMOUNT"), [1, 5]);
  assert.deepEqual(found("LS-AMOUNT", "= 1100"), [5]);
  assert.deepEqual(found("LT"), [1, 4]);
  assert.deepEqual(found("GV"), [1, 7], "a global seen again in the called method is no change");
  assert.deepEqual(found("SY-SUBRC"), [1, 5]);
  assert.deepEqual(found("RT", ""), [2, 3]);
  assert.equal(steps[2].values.GV, "5", "a called method sees the globals");
  assert.equal(steps[2].values.LS, undefined, "and not the caller's locals");
  assert.deepEqual(steps[3].values.LS, { AMOUNT: "", UNIT: "" }, "the caller has its own again");
  assert.equal(steps[5].values.SY.SUBRC, "0");
  assert.equal("LT" in steps[6].values, false, "a removed variable is gone");
  assert.equal(record.timeline[3].subrc, "0");
});

test("an imported run has its stack and the SAP source at the recorded lines, and is not doubled", async () => {
  const asked = [];
  const { record, result, again, count } = await replayOf(run(), async url => { asked.push(url); return source; });
  assert.deepEqual(asked.slice(0, 1), ["/sap/bc/adt/oo/classes/zcl_price/source/main"]);
  assert.deepEqual([result.name, result.steps, result.unread, result.changed], ["ZCL_PRICE", 7, [], []]);
  assert.equal(again.session_id, result.session_id); assert.equal(count, 1);
  assert.deepEqual(record.timeline[1].stack.map(frame => frame.unit), ["READ", "CALC"]);
  for (const [index, step] of run().SESSION.STEPS.entries()) {
    const at = record.timeline[index].at;
    assert.equal(record.sources[at.url].split("\n")[at.line - 1], step.CODE);
  }
});

test("comment lines above METHOD shift the source; changed or unreadable code leaves the executed lines", async () => {
  const shifted = run(); shifted.SESSION.STEPS.forEach(step => { step.LINE += 2; });
  const moved = await replayOf(shifted, async () => source);
  assert.deepEqual(moved.result.changed, []);
  assert.equal(moved.record.sources[moved.record.timeline[0].at.url].split("\n")[3], "    lt = read( ).");
  const other = await replayOf(run(), async () => source.replace("gv = ls-amount", "gv = 1"));
  assert.deepEqual(other.result.changed, [pool + "CM001"]);
  assert.equal(other.record.sources[other.record.timeline[5].at.url].split("\n")[4], "    gv = ls-amount.");
  const offline = await replayOf(run(), null);
  assert.equal(offline.result.unread.length, 2);
  assert.equal(offline.record.sources[offline.record.timeline[0].at.url].split("\n")[1], "    lt = read( ).");
});

test("a value assigned before ENDIF is there at ENDIF, though the export reads it a stop later", async () => {
  const data = run();
  data.SESSION.STEPS = [stop(1, 1, 10, 2, "    lv = 1."), stop(2, 1, 10, 3, "    ENDIF."), stop(3, 1, 10, 4, "  ELSE."), stop(4, 1, 10, 5, "    x( )."), stop(5, 1, 10, 6, "  ENDMETHOD.")];
  data.SESSION.CHANGES = [change(1, "LV", "LOCAL", ""), change(3, "LV", "LOCAL", "1100"), change(5, "LV", "LOCAL", "2")];
  const { found, steps } = page((await replayOf(data, null)).record);
  assert.deepEqual(found("LV"), [1, 2, 5]);
  assert.deepEqual(steps.map(step => step.values.LV), ["", "1100", "1100", "1100", "2"]);
});

test("SYST can be shown for a recording that kept SY, and only for one", async () => {
  const html = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
  const from = html.indexOf("function recordedSy("), code = html.slice(from, html.indexOf("/* What the assistant is given", from));
  const shown = timeline => {
    const controls = { syst: { style: {} }, initials: { style: {} } };
    vm.runInNewContext(code + ";syncVarSwitches();", { $: id => controls[id], picture: {}, INITIAL: { savedRecord: {} }, flow: { timeline }, replayAt: 0, stops: () => 1 });
    return controls.syst.style.display;
  };
  assert.equal(shown((await replayOf(run(), null)).record.timeline), "");
  assert.equal(shown([{ vars: [{ name: "Locals", children: [] }] }]), "none");
});

test("SY-SUBRC and SY-TABIX stand at the top with the stop's values, a failed one red", () => {
  const html = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
  const code = html.slice(html.indexOf("function syUpto("), html.indexOf("function drawPos(){"));
  const element = () => ({ childNodes: [], className: "", appendChild(child) { this.childNodes.push(child); }, set textContent(text) { this.childNodes = text ? [{ text }] : []; } });
  const box = element(), text = node => node.text ?? node.childNodes.map(text).join("");
  const sy = value => ({ vars: [{ name: "SY", children: [{ name: "SY", value }] }] });
  const context = vm.createContext({ $: () => box, document: { createElement: element, createTextNode: value => ({ text: value }) }, replayAt: 1,
    flow: { timeline: [sy({ SUBRC: "0", TABIX: "2" }), { vars: [] }, sy({ SUBRC: "4", TABIX: "2", INDEX: "3" })] } });
  vm.runInContext(code, context);
  const at = stop => { context.replayAt = stop; vm.runInContext("drawSy()", context); return box.childNodes.map(chip => [text(chip), chip.className.trim()]); };
  assert.deepEqual(at(1), [["SY-SUBRC 0", "ok"], ["SY-TABIX 2", ""]]);
  assert.deepEqual(at(2), [["SY-SUBRC 4", "bad new"], ["SY-TABIX 2", ""], ["SY-INDEX 3", ""]]);
  at(null); assert.equal(box.hidden, true);
});

test("SY is one structure, the changed component is marked and an empty SAP date is initial", async () => {
  const html = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
  const cut = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
  const rows = [], box = { textContent: "", appendChild() {} }, data = run();
  data.SESSION.CHANGES.push(change(1, "LV_DATE", "LOCAL", "0000-00-00"));
  const context = vm.createContext({ document: { createElement: () => ({ appendChild() {} }) }, INITIAL: {}, groupOn: () => true, flow: { timeline: (await replayOf(data, null)).record.timeline },
    $: id => id === "vars" ? box : { value: "", classList: { contains: () => id === "syst" } },
    drawRecordedTree: (table, name, value, depth, key, changed, before) => rows.push({ name, value, changed, before }) });
  vm.runInContext(cut("function initial(v){", "/* Which switch a group") + cut("/* Whether a recorded value is initial", "/* One stop into the record, once") + "drawRecordedVars(4)", context);
  const row = name => rows.find(item => item.name === name);
  assert.deepEqual([row("SY").value.SUBRC, row("SY").changed], ["0", true]);
  assert.equal(row("SY-SUBRC"), undefined); assert.equal(row("LV_DATE"), undefined);
  assert.deepEqual([row("LS").before.AMOUNT, row("LS").value.AMOUNT, row("LS").changed], ["", "1100", true]);
});

test("Coverage colours whole executed statements and leaves the branch that did not run", () => {
  const html = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
  const context = vm.createContext({ norm: url => url, flow: { timeline: [1, 2, 10].map(line => ({ at: { url: "a", line } })).concat({ at: { url: "b", line: 8 } }) } });
  vm.runInContext(html.slice(html.indexOf("function statementRanges("), html.indexOf("function drawCoverage(")), context);
  const lines = ["IF a = 'x.''y'.", "  b = COND #(", "* a comment. here", "    WHEN c = |1.{ d }.|", "", "    THEN `.` \" end.", "    ELSE 2 ).", "ELSE. b = 1.", "  c = 2.", "ENDIF."];
  assert.deepEqual(Object.keys(context.coveredLines("a", lines)).map(Number), [1, 2, 4, 6, 7, 10]);
});

test("Copy JSON is read with its clipboard line breaks and in parts; other text is refused", () => {
  const text = JSON.stringify(run());
  assert.equal(importer.parse("﻿" + text.replace('"STEPS":', '"STEPS":\r\n')).STEPS.length, 7);
  assert.equal(importer.parse(JSON.stringify({ join: "x", parts: text.match(/[\s\S]{1,1200}/g) })).STEPS.length, 7);
  assert.throws(() => importer.parse("ACE A4H/001 - values"), /not a complete Smart Debugger JSON/);
  assert.throws(() => importer.parse('{"SESSION":{"FORMAT":"other"}}'), /not a Smart Debugger JSON/);
});

test("a long packed number keeps all its digits", async () => {
  const data = run();
  data.SESSION.CHANGES.push({ STEP: 7, NAME: "LV_BIG", SCOPE: "LOCAL", VALUE: "12345678901234567890.12", REMOVED: "" });
  assert.equal(page((await replayOf(data, null)).record).steps[6].values.LV_BIG, "12345678901234567890.12");
});

test("the recordings list imports from the clipboard and from a file", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-smd-list-"));
  try {
    const file = path.join(root, "run.json"); fs.writeFileSync(file, JSON.stringify(run()));
    const commands = new Map(), posted = [], errors = [], said = []; let receive, clipboard = JSON.stringify(run());
    const panel = { webview: { postMessage: message => posted.push(message), onDidReceiveMessage: fn => { receive = fn; }, html: "" }, onDidDispose() {}, reveal() {} };
    const dialogs = [];
    const vscode = { Uri: { file: fsPath => ({ scheme: "file", fsPath }) }, ViewColumn: { Beside: 2 }, ProgressLocation: { Notification: 15 }, env: { clipboard: { readText: async () => clipboard } },
      workspace: { getConfiguration: () => ({ get: () => path.join(root, "runs") }) }, commands: { registerCommand: (name, fn) => commands.set(name, fn) },
      window: { createWebviewPanel: () => panel, withProgress: (_, work) => work(), showOpenDialog: async options => { dialogs.push(options); return [{ fsPath: file }]; },
        showInformationMessage: text => said.push(text), showWarningMessage: text => said.push(text), showErrorMessage: text => errors.push(text) } };
    const code = fs.readFileSync(path.join(__dirname, "../extension.js"), "utf8");
    const start = code.indexOf('vscode.commands.registerCommand("vertex.openSapDebugRuns"'), pinned = [], opened = [];
    vm.runInNewContext(code.slice(start, code.indexOf('vscode.commands.registerCommand("vertex.knownEvidenceSessions"', start)).trim().replace(/,$/, ""),
      { vscode, context: { globalStorageUri: { fsPath: root } }, fs, path, __dirname: path.join(__dirname, ".."), sapDebugRunsPanel: null, readMissingSources: async record => { opened.push(record.session_id); }, transpilerHistory: { list: () => [] },
        require: name => name.startsWith("./") ? require(path.join(__dirname, "..", name)) : require(name),
        active: () => ({ system: { name: "a4h", client: "001" } }), systems: () => [{ name: "a4h" }], pinTo: (name, work, client) => { pinned.push(name + "/" + client); return work(); }, sapCode: { sourceAt: async () => source } });
    await commands.get("vertex.openSapDebugRuns")();
    await receive({ action: "importClipboard" }); await receive({ action: "importFile" });
    assert.deepEqual(errors, []); assert.deepEqual(said, Array(2).fill("VERTEX: imported ZCL_PRICE, 7 steps.")); assert.equal(pinned[0], "a4h/001");
    assert.equal(dialogs[0].defaultUri?.scheme, "file", "the dialog opens on this computer, not in SAP's abap: workspace");
    assert.equal(posted.at(-1).runs.length, 1);
    await receive({ action: "open", key: posted.at(-1).runs[0].key });
    assert.match(panel.webview.html, /"savedRecord":/);
    assert.equal(opened.length, 1, "the code the recording lacks is read before it is shown");
    await receive({ call: "backToRecordings", generation: 1 });
    clipboard = "nothing"; await receive({ action: "importClipboard" });
    assert.match(errors[0], /not a complete Smart Debugger JSON/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("the recording profile is saved and opened through a dialog on this computer", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vertex-smd-profile-"));
  try {
    const file = path.join(root, "profile.json"), dialogs = [];
    const vscode = { Uri: { file: fsPath => ({ scheme: "file", fsPath }) }, window: {
      showSaveDialog: async options => { dialogs.push(options); return { fsPath: file }; },
      showOpenDialog: async options => { dialogs.push(options); return [{ fsPath: file }]; } } };
    const code = fs.readFileSync(path.join(__dirname, "../extension.js"), "utf8"), start = code.indexOf("async function profileFile(");
    const profileFile = vm.runInNewContext("(" + code.slice(start, code.indexOf("const ASSETS =", start)).trim() + ")", { vscode, fs, path, require });
    await profileFile({ action: "saveProfile", profile: { depth: 3 } });
    assert.equal((await profileFile({ action: "openProfile" })).profile.depth, 3);
    assert.deepEqual(dialogs.map(options => options.defaultUri?.scheme), ["file", "file"]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("reopening sparse CLASS_CONSTRUCTOR restores CALL FUNCTION parameters once and keeps recorded stops", async () => {
  const data = run(), method = "CLASS_CONSTRUCTOR";
  const lines = ["METHOD class_constructor.", "  DATA x TYPE i.", "  x = 1.", "  x = 2.",
    "  CALL FUNCTION 'CONVERT_DATE_TO_INTERNAL'", "    EXPORTING", "      input = x.", "ENDMETHOD."];
  data.SESSION.STEPS = [2, 3, 4, 5, 8].map((n, i) => ({ ...stop(i + 1, 1, 1, n, lines[n - 1]), EVENTNAME: method }));
  const { record } = await replayOf(data, null);
  const url = record.timeline[0].at.url, calls = [];
  const read = async address => { calls.push(address); return "CLASS zcl_price IMPLEMENTATION.\n" + lines.join("\n").replace("x = 1.", "x = 3.") + "\nENDCLASS."; };
  const result = await importer.completeReplay(record, read);
  assert.deepEqual(result.supplemented, [pool + "CM001"]);
  assert.deepEqual(record.sources[url].split("\n"), lines);
  await importer.completeReplay(record, read);
  assert.deepEqual(calls, ["/sap/bc/adt/oo/classes/zcl_price/source/main"]);
});

test("a method with over 200 header lines aligns and an ADT failure keeps the sparse recording", async () => {
  const data = run();
  data.SESSION.STEPS.forEach(step => { step.LINE += 300; });
  const { record } = await replayOf(data, null);
  const before = { ...record.sources };
  await importer.completeReplay(record, async () => { throw new Error("offline"); });
  assert.deepEqual(record.sources, before);
  await importer.completeReplay(record, async () => source);
  assert.equal(record.sources[record.timeline[0].at.url].split("\n")[300].trim(), "METHOD calc.");
});

/* ZSDE2 of 12/20/2026: Smart Debugger sent only the lines around some stops, and nothing for the methods and the
   function module. The recording names no system. */
const viewer = "ZCL_SDE_TABLE_VIEWER".padEnd(30, "=");
const adt = {
  "/sap/bc/adt/programs/programs/zsde2/source/main": ["REPORT zsde2.", "PARAMETERS p TYPE i.", "", "AT SELECTION-SCREEN.", "  p = 1.", "  p = 2.", "START-OF-SELECTION.", "  p = 3."],
  "/sap/bc/adt/oo/classes/zcl_sde_table_viewer/source/main": ["CLASS zcl_sde_table_viewer IMPLEMENTATION.", "  METHOD constructor.", "    a = 1.", "  ENDMETHOD.", "", "  METHOD create_alv.", "    b = 1.", "    b = 2.", "  ENDMETHOD.", "ENDCLASS."],
  "/sap/bc/adt/programs/includes/lsdtou06/source/main": ["FUNCTION ddut_texttable_get.", "*\"---", "  EXIT.", "ENDFUNCTION."]
};
function lacking(meta = {}) {
  const at = (program, include, line, unit) => { const frame = history.replayFrame({ program, include, line, event: unit, level: 1 }); return { at: { url: frame.url, line }, stack: [frame] }; };
  const url = include => history.replayFrame({ include }).url;
  return { url, record: { meta, timeline: [at("ZSDE2", "ZSDE2", 5, "%_SEL_SCREEN"), at("ZSDE2", "ZSDE2", 8, "START-OF-SELECTION"), at(viewer + "CP", viewer + "CM002", 2, "CONSTRUCTOR"),
    at(viewer + "CP", viewer + "CM003", 2, "CREATE_ALV"), at("SAPLSDTO", "LSDTOU06", 3, "DDUT_TEXTTABLE_GET"), at("SAPMSSYD", "<SYSINI>", 1, "%_INIT")],
    sources: { [url("ZSDE2")]: "\n\n\nAT SELECTION-SCREEN.\n  p = 1.\n  p = 2.", [url(viewer + "CM003")]: "\n    b = 1.\n    b = 2." } } };
}
function reading({ name = "A4H", texts = adt } = {}) {
  const said = [], calls = [], titles = [];
  return { said, calls, titles, host: { systems: () => [{ name: "E19" }, { name: "A4H" }], active: () => name ? { system: { name } } : { error: "No system configured." },
    vscode: { ProgressLocation: { Notification: 15 }, window: { withProgress: (options, work) => { titles.push(options.title); return work(); }, showWarningMessage: text => said.push(text) } },
    read: async (system, url) => { calls.push(system + " " + url); if (!texts[url]) throw new Error("404"); return texts[url].join("\n"); } } };
}

test("opening a recording reads the code it lacks through ADT, without a warning", async () => {
  const { record, url } = lacking(), { host, said, calls, titles } = reading();
  await importer.readMissingSources(record, host);
  assert.deepEqual(said, []);
  assert.deepEqual(record.sources[url("ZSDE2")].split("\n"), adt["/sap/bc/adt/programs/programs/zsde2/source/main"], "the lines outside the recorded part are filled in");
  assert.equal(record.sources[url(viewer + "CM002")], "  METHOD constructor.\n    a = 1.\n  ENDMETHOD.");
  assert.equal(record.sources[url(viewer + "CM003")], "\n    b = 1.\n    b = 2.", "a part that holds every step stays as it was recorded");
  assert.equal(record.sources[url("LSDTOU06")], undefined, "SAP standard is switched off, so its code is not read");
  assert.ok(!calls.some(call => call.includes("lsdtou06")));
  await importer.readMissingSources(record, host, true);
  assert.equal(record.sources[url("LSDTOU06")].split("\n")[2], "  EXIT.", "it is read once standard code is asked for");
  assert.equal(calls.filter(call => call.includes("/oo/classes/")).length, 1, "a class is read once for all its methods");
  assert.ok(calls.every(call => call.startsWith("A4H ")), "from the selected system, as the recording names none");
  assert.deepEqual(record.meta.supplemented, ["ZSDE2", viewer + "CM002", "LSDTOU06"]);
  assert.equal(record.meta.sourceSystem, "A4H");
  await importer.readMissingSources(record, host);
  await importer.readMissingSources(record, host, true);
  assert.equal(titles.length, 2, "a recording that has its code is not read again");
});

test("the code a recording lacks comes from the system it was made on, whichever is selected", async () => {
  const { record } = lacking({ system: "a4h", client: "200" }), { host, calls } = reading({ name: "E19" });
  await importer.readMissingSources(record, host);
  assert.ok(calls.length && calls.every(call => call.startsWith("A4H ")));
  const other = lacking({ system: "QAS" }), closed = reading();
  await importer.readMissingSources(other.record, closed.host);
  assert.deepEqual(closed.calls, []);
  assert.match(closed.said[0], /lacks code of ZSDE2, .*QAS is not among the systems configured/);
  const none = reading({ name: "" });
  await importer.readMissingSources(lacking().record, none.host);
  assert.match(none.said[0], /No system configured/);
});

test("code changed since the recording, or not read, is said and leaves the recorded lines", async () => {
  const { record, url } = lacking(), before = { ...record.sources };
  const texts = { ...adt, "/sap/bc/adt/programs/programs/zsde2/source/main": ["REPORT zsde2.", "WRITE 1."],
    "/sap/bc/adt/programs/includes/lsdtou06/source/main": ["FUNCTION ddut_texttable_get.", "", "", "ENDFUNCTION."] };
  delete texts["/sap/bc/adt/oo/classes/zcl_sde_table_viewer/source/main"];
  const { host, said } = reading({ texts });
  await importer.readMissingSources(record, host);
  assert.deepEqual(record.sources, before);
  assert.equal(said.length, 2);
  assert.match(said[0], /not read from A4H: ZCL_SDE_TABLE_VIEWER=+CM002\. .*404/);
  assert.match(said[1], /no longer matches the recording: ZSDE2\./);
  await importer.readMissingSources(record, host, true);
  assert.match(said[2], /no longer matches the recording: LSDTOU06/);
  assert.equal(record.meta.sourceSystem, undefined);
});

test("a recording imported without SAP stays offline", async () => {
  const { record } = lacking({ offline: true }), { host, said, calls } = reading();
  await importer.readMissingSources(record, host);
  assert.deepEqual([said, calls], [[], []]);
});

test("a recording that has all its code never asks ADT, even when a source starts with an empty line", async () => {
  const { record, url } = lacking(), { host, said, calls } = reading({ name: "" });
  record.sources = { [url("ZSDE2")]: "\nREPORT zsde2.\n\nAT SELECTION-SCREEN.\n  p = 1.\n  p = 2.\nSTART-OF-SELECTION.\n  p = 3.",
    [url(viewer + "CM002")]: "METHOD constructor.\n  a = 1.\nENDMETHOD.", [url(viewer + "CM003")]: "METHOD create_alv.\n  b = 1.\nENDMETHOD.", [url("LSDTOU06")]: "FUNCTION x.\n\n  EXIT.\nENDFUNCTION." };
  const before = { ...record.sources };
  await importer.readMissingSources(record, host);
  assert.deepEqual([said, calls, record.sources], [[], [], before]);
});
