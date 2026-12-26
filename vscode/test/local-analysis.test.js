"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const local = require("../local-analysis");
const navigation = require("../local-navigation");
const path = require("node:path");

// Folders on the platform's own drive, so path splits them on Windows and macOS alike.
const disk = (...parts) => path.join(path.parse(process.cwd()).root, ...parts);

function document(name, text) {
  const uri = { scheme: "file", fsPath: name, toString: () => "file:///" + name };
  return { uri, languageId: "abap", getText: () => text, lineCount: text.split(/\r?\n/).length,
    offsetAt: at => text.split(/\r?\n/).slice(0, at.line).join("\n").length + (at.line ? 1 : 0) + at.character };
}

const program = document("zreport.prog.abap", "REPORT zreport.\nSTART-OF-SELECTION.\nDATA(result) = NEW zcl_calc( )->run( ).\nWRITE result.");
const klass = document("zcl_calc.clas.abap", "CLASS zcl_calc DEFINITION.\n PUBLIC SECTION.\n METHODS run.\nENDCLASS.\nCLASS zcl_calc IMPLEMENTATION.\n METHOD run.\n DATA x TYPE i.\n x = 1.\n ENDMETHOD.\nENDCLASS.");
const documents = new Map([[program.uri.toString(), program], [klass.uri.toString(), klass]]);
const vscode = { workspace: { findFiles: async () => [...documents.values()].map(d => d.uri),
  openTextDocument: async uri => documents.get(uri.toString()) },
  Position: class { constructor(line, character) { this.line = line; this.character = character; } },
  Range: class { constructor(startLine, startCharacter, endLine, endCharacter) { this.start = { line: startLine, character: startCharacter }; this.end = { line: endLine, character: endCharacter }; } },
  Location: class { constructor(uri, range) { this.uri = uri; this.range = range; } } };

test("local object identity follows abapGit filenames and current editor source", () => {
  assert.deepEqual(local.sourceObject(program), { object_name: "ZREPORT", object_type: "PROG" });
  assert.deepEqual(local.sourceObject(klass), { object_name: "ZCL_CALC", object_type: "CLAS" });
});

test("local class offers UML, metrics, logic and calls through abaplint", async () => {
  const session = local.create(vscode, klass, local.sourceObject(klass));
  const root = "/sap/bc/adt/vertex/";
  const metrics = await session.request(root + "metrics/ZCL_CALC?type=CLAS");
  assert.equal(metrics.engine, "Local source + abaplint");
  assert.ok(metrics.units.some(unit => /RUN/.test(unit.unit_name)));
  const uml = await session.request(root + "class/ZCL_CALC");
  assert.ok(uml.nodes.some(node => node.name === "ZCL_CALC"));
  const logic = await session.request(root + "flow/ZCL_CALC?type=CLAS&mode=scheme&unit=RUN");
  assert.match(logic.mermaid, /flowchart/i);
  const calls = await session.request(root + "flow/ZCL_CALC?type=CLAS&mode=calls");
  assert.match(calls.mermaid, /flowchart/i);
});

test("local UML method opens beside the diagram without taking focus", async () => {
  let options, selected;
  const host = { ...vscode, ViewColumn: { One: 1, Beside: -2 },
    Selection: class { constructor(start) { selected = start; } },
    TextEditorRevealType: { InCenterIfOutsideViewport: 1 },
    window: { showTextDocument: async (_document, value) => { options = value; return { selection: null, revealRange() {} }; } } };
  await local.create(host, klass, local.sourceObject(klass)).openSource({ name: "ZCL_CALC", type: "CLAS", method: "RUN", beside: true, preserveFocus: true });
  assert.equal(options.viewColumn, -2);
  assert.equal(options.preserveFocus, true);
  assert.equal(selected.line, 5);
});

test("local folder analyzes its ABAP classes as one package", async () => {
  const folder = { scheme: "file", fsPath: disk("work"), path: disk("work") };
  const first = document(disk("work", "zcl_first.clas.abap"), "CLASS zcl_first DEFINITION.\n PUBLIC SECTION.\n METHODS run.\nENDCLASS.\nCLASS zcl_first IMPLEMENTATION.\n METHOD run.\n ENDMETHOD.\nENDCLASS.");
  const second = document(disk("work", "sub", "zcl_second.clas.abap"), "CLASS zcl_second DEFINITION.\n PUBLIC SECTION.\n METHODS run.\nENDCLASS.\nCLASS zcl_second IMPLEMENTATION.\n METHOD run.\n ENDMETHOD.\nENDCLASS.");
  const outside = document(disk("other", "zcl_outside.clas.abap"), "CLASS zcl_outside DEFINITION. ENDCLASS.");
  const files = new Map([first, second, outside].map(item => [item.uri.toString(), item]));
  const host = { ...vscode, RelativePattern: class { constructor(base, pattern) { this.base = base; this.pattern = pattern; } },
    workspace: { findFiles: async () => [...files.values()].map(item => item.uri), openTextDocument: async uri => files.get(uri.toString()) } };
  const session = await local.createPackage(host, folder);
  const uml = await session.request("/sap/bc/adt/vertex/package/WORK?type=DEVC");
  assert.deepEqual(uml.nodes.map(node => node.name).sort(), ["ZCL_FIRST", "ZCL_SECOND"]);
  const progress = [];
  const metrics = await session.request("/sap/bc/adt/vertex/metrics/WORK?type=DEVC", text => progress.push(text));
  assert.deepEqual(metrics.objects.map(item => item.object).sort(), ["ZCL_FIRST", "ZCL_SECOND"]);
  assert.ok(progress.some(text => /Reusing ZCL_FIRST \(cached\)/.test(text)), progress.join("\n"));
});

test("local folder lists its potential problems and the files it did not read", async () => {
  const folder = { scheme: "file", fsPath: disk("work"), path: disk("work") };
  const item = document(disk("work", "zloop.prog.abap"), "REPORT zloop.\nSTART-OF-SELECTION.\nDO 3 TIMES.\nSELECT SINGLE matnr FROM mara INTO @DATA(lv).\nENDDO.");
  // Two classes with a local class of one name, one of them with test classes: abapGit's files of a class.
  const local_ = "CLASS lcl DEFINITION.\nPUBLIC SECTION.\nMETHODS run.\nENDCLASS.\nCLASS lcl IMPLEMENTATION.\nMETHOD run.\nDO 3 TIMES.\nCOMMIT WORK.\nENDDO.\nENDMETHOD.\nENDCLASS.";
  const main = name => document(disk("work", name + ".clas.abap"), "CLASS " + name + " DEFINITION.\nENDCLASS.\nCLASS " + name + " IMPLEMENTATION.\nENDCLASS.");
  const x = document(disk("work", "zcl_x.clas.locals_imp.abap"), local_), y = document(disk("work", "zcl_y.clas.locals_imp.abap"), local_);
  const tests = document(disk("work", "zcl_x.clas.testclasses.abap"), "CLASS ltcl DEFINITION FOR TESTING. ENDCLASS.");
  const files = new Map([item, main("zcl_x"), main("zcl_y"), x, y, tests].map(file => [file.uri.toString(), file]));
  const host = { ...vscode, RelativePattern: class {}, workspace: { findFiles: async () => [...files.values()].map(file => file.uri),
    openTextDocument: async uri => files.get(uri.toString()) } };
  const session = await local.createPackage(host, folder);
  const result = await session.request("/sap/bc/adt/vertex/problems/WORK?type=DEVC");
  assert.deepEqual(result.findings.map(f => [f.rule, f.open.name, f.open.line]),
    [["commit-in-loop", "ZCL_X.implementations", 8], ["commit-in-loop", "ZCL_Y.implementations", 8], ["db-in-loop", "ZLOOP", 4]]);
  assert.deepEqual(result.skipped, ["zcl_x.clas.testclasses.abap"]);
  assert.equal(await session.find("ZCL_Y.implementations", "CLAS"), y);
  const metrics = await session.request("/sap/bc/adt/vertex/metrics/WORK?type=DEVC");
  assert.ok(metrics.units.some(u => u.unit_name === "LCL=>RUN" && /^ZCL_[XY]\.implementations$/.test(u.writtenIn?.name)));
  await assert.rejects(require("../frontend-analysis").request({}, "/sap/bc/adt/vertex/problems/ZPACK?type=DEVC"), /local folder/);
});

test("local package cache refreshes after an editor change", async () => {
  const folder = { scheme: "file", fsPath: disk("work"), path: disk("work") };
  let text = "CLASS zcl_live DEFINITION. PUBLIC SECTION. METHODS first. ENDCLASS. CLASS zcl_live IMPLEMENTATION. METHOD first. ENDMETHOD. ENDCLASS.";
  const item = document(disk("work", "zcl_live.clas.abap"), text);
  item.version = 1; item.getText = () => text;
  const host = { ...vscode, RelativePattern: class {}, workspace: { findFiles: async () => [item.uri], openTextDocument: async () => item } };
  const session = await local.createPackage(host, folder);
  const resource = "/sap/bc/adt/vertex/package/WORK?type=DEVC";
  assert.deepEqual((await session.request(resource)).nodes[0].methods.map(method => method.name), ["FIRST"]);
  text = text.replace("METHODS first.", "METHODS first. METHODS second."); item.version++;
  assert.deepEqual((await session.request(resource)).nodes[0].methods.map(method => method.name), ["FIRST", "SECOND"]);
});

test("local source lookup prefers the active file's package folder", async () => {
  const owner = document(disk("work", "src", "zmain.prog.abap"), "REPORT zmain.");
  const ownClass = document(disk("work", "src", "zcl_target.clas.abap"), "CLASS zcl_target DEFINITION. ENDCLASS.");
  const foreignClass = document(disk("other", "zcl_target.clas.abap"), "CLASS zcl_target DEFINITION. ENDCLASS.");
  const files = new Map([foreignClass, owner, ownClass].map(item => [item.uri.toString(), item]));
  const host = { ...vscode, workspace: { findFiles: async () => [...files.values()].map(item => item.uri),
    openTextDocument: async uri => files.get(uri.toString()) } };
  const session = local.create(host, owner, local.sourceObject(owner));
  assert.equal(await session.find("ZCL_TARGET", "CLAS"), ownClass);
});

test("a transpiler run's objects are found among its own sources, never in the workspace", async () => {
  // The copies read from SAP sit outside the workspace: the program under sap/, the classes under src/.
  const owner = document(disk("tmp", "run", "sap", "zmain.prog.abap"), "REPORT zmain.");
  const copy = document(disk("tmp", "run", "src", "zcl_target.clas.abap"), "CLASS zcl_target DEFINITION. ENDCLASS.");
  const include = document(disk("tmp", "run", "src", "zcl_target.clas.locals_imp.abap"), "CLASS lcl DEFINITION. ENDCLASS.");
  const workspaceClass = document(disk("work", "src", "zcl_target.clas.abap"), "CLASS zcl_target DEFINITION. ENDCLASS.");
  const files = new Map([owner, copy, include, workspaceClass].map(item => [item.uri.toString(), item]));
  const host = { ...vscode, Uri: { file: name => ({ toString: () => "file:///" + name }) },
    workspace: { findFiles: async () => [workspaceClass.uri], openTextDocument: async uri => files.get(uri.toString()) } };
  const session = local.create(host, owner, local.sourceObject(owner), [owner, include, copy].map(item => item.uri.fsPath));
  assert.equal(await session.find("ZCL_TARGET", "CLAS"), copy);
  await assert.rejects(session.find("ZCL_OTHER", "CLAS"), /ZCL_OTHER is not among the sources of this run/);
});

test("local variables expand an inline method result using its interface structure", async () => {
  const report = document(disk("work", "src", "zresult.prog.abap"),
    "REPORT zresult.\nSTART-OF-SELECTION.\nDATA(ls_result) = NEW zcl_calc_facade( )->run( ).\nWRITE ls_result-amount.");
  const facade = document(disk("work", "src", "zcl_calc_facade.clas.abap"),
    "CLASS zcl_calc_facade DEFINITION.\n PUBLIC SECTION.\n METHODS run RETURNING VALUE(rs_result) TYPE zif_calc_types=>ty_result.\nENDCLASS.\nCLASS zcl_calc_facade IMPLEMENTATION.\n METHOD run.\n ENDMETHOD.\nENDCLASS.");
  const types = document(disk("work", "src", "zif_calc_types.intf.abap"),
    "INTERFACE zif_calc_types.\n TYPES: BEGIN OF ty_result,\n amount TYPE i,\n currency TYPE string,\n END OF ty_result.\nENDINTERFACE.");
  const files = new Map([report, facade, types].map(item => [item.uri.toString(), item]));
  const host = { ...vscode, workspace: { findFiles: async () => [...files.values()].map(item => item.uri),
    openTextDocument: async uri => files.get(uri.toString()) } };
  const result = await local.declaredVariables(report, { line: 3 }, host);
  const value = result.globals.find(item => item.name.toUpperCase() === "LS_RESULT");
  assert.equal(value.type.toUpperCase(), "ZIF_CALC_TYPES=>TY_RESULT");
  assert.deepEqual(value.components?.map(item => item.name.toUpperCase()), ["AMOUNT", "CURRENCY"], JSON.stringify(value));
});

test("a followed demo result loads its local call path, BSE and formula", async () => {
  const fixture = require("./fixtures/value-origin-demo.json");
  const files = fixture.map(source => document(disk("work", "demo") + path.sep + source.id, source.text));
  const byUri = new Map(files.map(item => [item.uri.toString(), item]));
  const host = { ...vscode, workspace: { findFiles: async () => files.map(item => item.uri),
    openTextDocument: async uri => byUri.get(uri.toString()) } };
  const report = files.find(item => item.uri.fsPath.endsWith("zvertex_debug_lab.prog.abap"));
  const target = { line: 16, variable: "LS_RESULT-AMOUNT",
    column: require("../value-origin-points").columnOf(report.getText().split(/\r?\n/)[15], "LS_RESULT-AMOUNT") };
  const loaded = await local.originSources(host, report, target);
  const graph = require("../value-origin").analyze(loaded.sources, loaded.target);
  const points = require("../value-origin-points").pointsOf(graph, loaded.sources);
  const formula = require("../value-origin-formula").formula(graph);
  assert.ok(points.some(point => point.name === "ZCL_PRICE_ROAD"), JSON.stringify(points));
  assert.ok(points.some(point => point.name === "ZCL_CALC_FACADE"), JSON.stringify(points));
  assert.ok(formula.nodes.length > 1);
});

test("local source lookup rejects ambiguous names outside the active package folder", async () => {
  const owner = document(disk("work", "src", "zmain.prog.abap"), "REPORT zmain.");
  const left = document(disk("work", "left", "zcl_target.clas.abap"), "CLASS zcl_target DEFINITION. ENDCLASS.");
  const right = document(disk("work", "right", "zcl_target.clas.abap"), "CLASS zcl_target DEFINITION. ENDCLASS.");
  const files = new Map([owner, left, right].map(item => [item.uri.toString(), item]));
  const host = { ...vscode, workspace: { findFiles: async () => [...files.values()].map(item => item.uri),
    openTextDocument: async uri => files.get(uri.toString()) } };
  const session = local.create(host, owner, local.sourceObject(owner));
  await assert.rejects(session.find("ZCL_TARGET", "CLAS"), /multiple package folders/);
});

test("local package reports ambiguous object names instead of opening another package's file", async () => {
  const folder = { scheme: "file", fsPath: disk("work"), path: disk("work") };
  const first = document(disk("work", "one", "zcl_same.clas.abap"), "CLASS zcl_same DEFINITION. ENDCLASS.");
  const second = document(disk("work", "two", "zcl_same.clas.abap"), "CLASS zcl_same DEFINITION. ENDCLASS.");
  const files = new Map([first, second].map(item => [item.uri.toString(), item]));
  const host = { ...vscode, workspace: { findFiles: async () => [...files.values()].map(item => item.uri),
    openTextDocument: async uri => files.get(uri.toString()) } };
  await assert.rejects(local.createPackage(host, folder), /multiple folders/);
});

test("local forward analysis reads unsaved source and links to local documents", async () => {
  const result = await local.originSources(vscode, program,
    { source: program.uri.toString(), line: 4, column: 6, variable: "RESULT" });
  assert.equal(result.sources[0].text, program.getText());
  assert.equal(result.sourceFor(program.uri.toString()), program.uri.toString());
  assert.equal((await result.openSource(result.sources[0], { line: 3 })).document, program);
});

test("local definition navigates from a program to a class and its method", async () => {
  const cls = await navigation.resolve(vscode, program, { line: 2, character: 23 });
  assert.equal(cls.target.uri.toString(), klass.uri.toString());
  assert.equal(cls.target.range.start.line, 0);
  const method = await navigation.resolve(vscode, program, { line: 2, character: 33 });
  assert.equal(method.target.uri.toString(), klass.uri.toString());
  assert.equal(method.target.range.start.line, 5);
});

test("local definition follows NEW facade call to RUN implementation", async () => {
  const source = document("zvertex_debug_lab.prog.abap",
    "REPORT zvertex_debug_lab.\nDATA lv_scenario TYPE string.\nDATA(ls_result) = NEW zcl_calc_facade( )->run( iv_scenario = lv_scenario ).");
  const facade = document("zcl_calc_facade.clas.abap",
    "CLASS zcl_calc_facade DEFINITION PUBLIC.\n PUBLIC SECTION.\n METHODS run IMPORTING iv_scenario TYPE string RETURNING VALUE(rv) TYPE string.\nENDCLASS.\n" +
    "CLASS zcl_calc_facade IMPLEMENTATION.\n METHOD run.\n ENDMETHOD.\nENDCLASS.");
  const files = new Map([source, facade].map(item => [item.uri.toString(), item]));
  const host = { ...vscode, workspace: { findFiles: async () => [...files.values()].map(item => item.uri),
    openTextDocument: async uri => files.get(uri.toString()) } };
  const column = source.getText().split("\n")[2].indexOf("run(") + 1;
  const result = await navigation.resolve(host, source, { line: 2, character: column });
  assert.equal(result.target.uri.toString(), facade.uri.toString());
  assert.equal(result.target.range.start.line, 5);
});

test("local backward usage finds calls in workspace source without SAP", async () => {
  const callers = local.whereUsed(vscode, klass, async (document, data) => ({
    id: document.uri.toString(), text: document.getText(), objectName: data.object_name, objectType: data.object_type
  }));
  const source = { text: klass.getText(), objectName: "ZCL_CALC", objectType: "CLAS" };
  const result = await callers(source, 6, 8);
  assert.deepEqual(result.places.map(place => [place.source.objectName, place.line]), [["ZREPORT", 3]]);
});

test("local report draws the Logic diagram of its events and forms", async () => {
  const text = "REPORT zlogic.\nPARAMETERS p TYPE i.\nAT SELECTION-SCREEN.\n IF p < 0.\n MESSAGE 'x' TYPE 'E'.\n ENDIF.\nSTART-OF-SELECTION.\n p = p + 1.\n PERFORM show USING p.\nFORM show USING v TYPE i.\n WRITE v.\nENDFORM.";
  const report = document("zlogic.prog.abap", text);
  const host = { workspace: { findFiles: async () => [report.uri], openTextDocument: async () => report } };
  const session = local.create(host, report, local.sourceObject(report));
  const root = "/sap/bc/adt/vertex/flow/ZLOGIC?type=PROG&mode=scheme&depth=3&unit=";
  const event = await session.request(root + "START-OF-SELECTION");
  assert.match(event.mermaid, /start --> p\d+/);
  assert.match(event.mermaid, /p = p \+ 1/);
  assert.doesNotMatch(event.mermaid, /\("START-OF-SELECTION\./);
  const screen = await session.request(root + encodeURIComponent("AT SELECTION-SCREEN"));
  assert.match(screen.mermaid, /MESSAGE 'x'/);
  const form = await session.request(root + "SHOW");
  assert.match(form.mermaid, /WRITE v/);
});
