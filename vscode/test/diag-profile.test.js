"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

/* The model of the DIAG recording panel of VERTEX Smart Debugger, as the page has it. */
function model() {
  const page = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
  const from = page.indexOf("function diagObject("), to = page.indexOf("/* ---------- DIAG recording: end of the model ---------- */");
  assert.ok(from > 0 && to > from, "the page holds the DIAG profile model");
  const context = { customer: program => /^(?:SAPL|SAPM|SAPD)?[ZY]/i.test(String(program || "")) };
  vm.createContext(context);
  vm.runInContext(page.slice(from, to), context);
  return context;
}

// A trial run: frames of a report, two methods of one class, a function module and SAP standard.
const frames = [
  { index: 0, program: "ZSDE2", include: "ZSDE2", unit: "START-OF-SELECTION" },
  { index: 1, program: "ZCL_SDE_TABLE_VIEWER==========CP", include: "ZCL_SDE_TABLE_VIEWER==========CM002", unit: "CONSTRUCTOR" },
  { index: 2, program: "ZCL_SDE_TABLE_VIEWER==========CP", include: "ZCL_SDE_TABLE_VIEWER==========CM008", unit: "DISPLAY" },
  { index: 3, program: "ZCL_SDE_TABLE_VIEWER==========CP", include: "ZCL_SDE_TABLE_VIEWER==========CM002", unit: "CONSTRUCTOR" },
  { index: 4, program: "SAPLZSDE_FG", include: "LZSDE_FGU01", unit: "Z_SDE_READ" },
  { index: 5, program: "SAPLSDIFRUNTIME", include: "LSDIFRUNTIMEU02", unit: "DD_INT_UPDATE" }
];

test("a trial run's frames become objects with the includes a profile can name", () => {
  const { diagTree, diagObject } = model();
  assert.equal(diagObject("ZCL_A_CLASS_NAME_OF_THIRTY_CHRCP"), "ZCL_A_CLASS_NAME_OF_THIRTY_CHR");
  const tree = JSON.parse(JSON.stringify(diagTree(frames)));
  assert.deepEqual(tree.map(o => [o.key, o.customer, o.count, o.parts.map(p => p.key)]), [
    ["ZCL_SDE_TABLE_VIEWER", true, 3, ["ZCL_SDE_TABLE_VIEWER==========CM002", "ZCL_SDE_TABLE_VIEWER==========CM008"]],
    ["ZSDE2", true, 1, []],
    ["ZSDE_FG", true, 1, ["LZSDE_FGU01"]],
    ["SDIFRUNTIME", false, 1, ["LSDIFRUNTIMEU02"]]
  ]);
  assert.deepEqual(tree[0].parts.map(p => [p.units, p.count, p.first]), [[["CONSTRUCTOR"], 2, 1], [["DISPLAY"], 1, 2]]);
});

test("the profile records whole objects, single methods when the class is mixed, and no SAP standard by default", () => {
  const { diagTree, diagProfile } = model();
  const tree = diagTree(frames);
  assert.deepEqual(JSON.parse(JSON.stringify(diagProfile(tree, {}, 0, false, []))), { record: ["ZCL_SDE_TABLE_VIEWER", "ZSDE2", "ZSDE_FG"] });
  // DISPLAY unchecked: the class is recorded through its other method only; the function group is left out.
  const checks = { "ZCL_SDE_TABLE_VIEWER==========CM008": false, "LZSDE_FGU01": false, "LSDIFRUNTIMEU02": true };
  assert.deepEqual(JSON.parse(JSON.stringify(diagProfile(tree, checks, 2, true, [{ name: "LS_ROW" }]))), {
    record: ["ZCL_SDE_TABLE_VIEWER==========CM002", "ZSDE2", "SDIFRUNTIME"], depth: 2, skip_rfc: true, variables: [{ name: "LS_ROW" }] });
  const none = { "ZCL_SDE_TABLE_VIEWER==========CM002": false, "ZCL_SDE_TABLE_VIEWER==========CM008": false, ZSDE2: false, "LZSDE_FGU01": false };
  assert.deepEqual(JSON.parse(JSON.stringify(diagProfile(tree, none, 0, false, []))), {}, "nothing chosen: an empty profile, which the panel warns records everything");
});

test("Values from BSE reads the names of the slice where its places are", () => {
  const { diagSliceValues } = model();
  const points = { "ZCL_SDE_TABLE_VIEWER==========CP:27": { name: "ZCL_SDE_TABLE_VIEWER==========CP", line: 27, names: ["ls_row", "LV_TABLE"] },
    "ZSDE2:12": { name: "ZSDE2", line: 12 } };
  assert.deepEqual(JSON.parse(JSON.stringify(diagSliceValues(points, "LV_TABLE"))), [
    { program: "ZCL_SDE_TABLE_VIEWER*", name: "LS_ROW" }, { program: "ZCL_SDE_TABLE_VIEWER*", name: "LV_TABLE" }, { program: "ZSDE2*", name: "LV_TABLE" }]);
});

test("the Analysis tree switches classes and routines off as the profile's skip, the program's events never", () => {
  const { diagSkipMasks, diagProfile, diagTree } = model();
  const masks = node => JSON.parse(JSON.stringify(diagSkipMasks(node, "ZSDE2")));
  assert.deepEqual(masks({ id: "bseroot", type: "program", owner: "ZSDE2" }), []);
  assert.deepEqual(masks({ id: "f1", type: "class", owner: "ZCL_SDE_APPL" }), [{ mask: "ZCL_SDE_APPL", kind: "class" }]);
  assert.deepEqual(masks({ id: "f2", type: "method", location: "ZCL_SDE_APPL→INIT_LANG", colorType: "method" }),
    [{ mask: "ZCL_SDE_APPL", kind: "class" }, { mask: "ZCL_SDE_APPL=>INIT_LANG", kind: "method", of: "ZCL_SDE_APPL" }]);
  assert.deepEqual(masks({ id: "f3", type: "method", location: "ZSDE2→AT SELECTION-SCREEN", colorType: "event" }), [], "an event is where the run starts");
  assert.deepEqual(masks({ id: "f4", type: "method", location: "ZSDE2→SEARCH_CDS", colorType: "form" }), [{ mask: "ZSDE2=>SEARCH_CDS", kind: "method", of: "" }]);
  assert.deepEqual(masks({ id: "f5", type: "method", location: "ZSDE_FG→Z_SDE_READ", colorType: "func" }), [{ mask: "Z_SDE_READ", kind: "method" }]);
  const profile = diagProfile(diagTree(frames), {}, 0, false, [], { "ZCL_SDE_PLUGINS": true, "ZCL_SDE_APPL=>EXIT": true, "ZCL_SDE_SQL": false });
  assert.deepEqual(JSON.parse(JSON.stringify(profile)).skip, ["ZCL_SDE_APPL=>EXIT", "ZCL_SDE_PLUGINS"], "switched back on is not skipped");
});

test("the tree carries the switches only where the host gives vertexFlowSkip, and a method of a class switched off stays off", () => {
  const flow = fs.readFileSync(path.join(__dirname, "../../org.vertex.abap.ui/resources/vertex-flow.js"), "utf8");
  assert.match(flow, /const skip=window\.vertexFlowSkip;if\(skip\)\{/);
  assert.match(flow, /box\.disabled=!!box\.dataset\.of&&skip\.off\(box\.dataset\.of\)/);
  const page = fs.readFileSync(path.join(__dirname, "../pages/visual-debug.html"), "utf8");
  assert.match(page, /if\(!\$\("spaceDiag"\)\.hidden\)window\.vertexFlowSkip=\{masks:diagSkipMasks/);
});
