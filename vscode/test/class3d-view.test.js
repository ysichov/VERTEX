"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { routineAt, rowOf, arrange, stackOf, stackPlace } = require("../../org.vertex.abap.ui/resources/vertex-class3d.js");
const { build } = require("../../org.vertex.abap.ui/resources/vertex-impulse.js");
const read = (name) => fs.readFileSync(path.resolve(__dirname, "../..", name), "utf8");

test("A plate holds the whole routine its line stands in", () => {
  const lines = ["CLASS zcl_a IMPLEMENTATION.", "  METHOD run.", "    a = 1.", "  ENDMETHOD.", "", "  METHOD stop.", "    b = 2.", "  ENDMETHOD.", "ENDCLASS."];
  assert.deepEqual(routineAt(lines, 3), { first: 2, lines: lines.slice(1, 4) });
  assert.deepEqual(routineAt(lines, 2).first, 2);
  assert.deepEqual(routineAt(lines, 8), { first: 6, lines: lines.slice(5, 8) });
  const report = ["REPORT zdemo.", "START-OF-SELECTION.", "  PERFORM go.", "FORM go.", "  WRITE 1.", "ENDFORM."];
  assert.deepEqual(routineAt(report, 3), { first: 2, lines: report.slice(1, 3) });
  assert.deepEqual(routineAt(report, 5), { first: 4, lines: report.slice(3, 6) });
  assert.equal(routineAt(null, 1), null);
  assert.equal(routineAt(report, 0), null);
  assert.equal(routineAt(report, 99), null);
});

test("A source line finds its row, also where only analyzed statements are shown", () => {
  assert.equal(rowOf({ first: 10, lines: ["a", "b"] }, 11), 1);
  assert.equal(rowOf({ first: 10, lines: ["a", "b"] }, 12), -1);
  assert.equal(rowOf({ numbers: [3, 7, 20], lines: ["a", "b", "c"] }, 9), 1);
  assert.equal(rowOf({ numbers: [3], lines: ["a"] }, 1), -1);
  assert.equal(rowOf(null, 5), -1);
});

test("Plates get one place each and the sphere grows with their number", () => {
  let radius = 0;
  for (const n of [1, 7, 20, 60]) {
    const { cells, radius: r } = arrange(n);
    assert.equal(cells.length, n);
    assert.equal(new Set(cells.map((c) => c.yaw.toFixed(3) + "/" + c.tilt.toFixed(3))).size, n);
    assert.ok(r >= radius);
    radius = r;
  }
  assert.deepEqual(arrange(1).cells[0], { yaw: 0, tilt: 0 });
});

test("The stack of a stop is read outermost first, without the frames the filter hides", () => {
  const a = { program: "ZCL_DEMO", unit: "RUN", unitType: "METHOD", line: 5 }, sap = { program: "CL_SAP", unit: "SHOW", unitType: "METHOD", line: 1 }, b = { program: "ZCL_DEMO", unit: "PARSE", unitType: "METHOD", line: 9 };
  const stop = { stack: [b, sap, a] }, model = build([stop], false, null, (name) => /^Z/.test(name));
  assert.deepEqual(stackOf(model, stop).map((f) => [f.method.m, f.line]), [["RUN", 5], ["PARSE", 9]]);
  assert.deepEqual(stackOf(model, undefined), []);
});

test("Every caller stands farther back and shows a strip of its window above the one before it", () => {
  for (const eye of [{ x: 0, y: 0.8, d: 5 }, { x: 1.5, y: 0.8, d: 12 }]) {
    let above = null;
    for (let k = 0; k <= 4; k++) {
      const p = stackPlace(k, eye), seen = { x: eye.x + (p.x - eye.x) * p.ratio, y: eye.y + (p.y - eye.y) * p.ratio };
      if (above) {
        assert.ok(p.z < above.z);
        assert.ok(seen.x > above.seen.x);
        assert.ok(Math.abs(seen.y - above.seen.y - 0.58 * p.ratio) < 1e-9);
      }
      above = { z: p.z, seen };
    }
  }
});

test("Both debugger hosts offer the 3D view and ship its files", () => {
  const pages = ["vscode/pages/visual-debug.html", "org.vertex.abap.ui/assistant/visual-debug.html"].map(read);
  assert.equal(pages[0], pages[1]);
  assert.match(pages[0], /<button id="class3d"[^>]*>3D</);
  assert.match(pages[0], /class3dAsset\("three"/);
  assert.match(pages[0], /vertexClass3d\.mount/);
  for (const file of ["vscode/extension.js", "vscode/package.js", "org.vertex.abap.ui/src/org/vertex/abap/ui/DebugMonitorView.java"]) {
    assert.match(read(file), /vertex-class3d\.js/);
    assert.match(read(file), /three\.min\.js/);
  }
});

test("A caller chosen in 3D shows the values of its own last stop before the call", () => {
  const page = read("vscode/pages/visual-debug.html").replace(/\r\n/g, "\n"), from = page.indexOf("function class3dFrameStep(");
  const code = page.slice(from, page.indexOf("\n}\n", from) + 2), flow = { timeline: [] };
  const step = new Function("flow", code + "return class3dFrameStep;")(flow);
  const main = (line) => ({ program: "ZREP", unit: "MAIN", line }), a = (line) => ({ program: "ZREP", unit: "A", line }), b = (line) => ({ program: "ZREP", unit: "B", line });
  flow.timeline = [[main(1)], [a(5), main(2)], [main(3)], [b(8), main(4)], [a(5), b(9), main(4)]].map((stack) => ({ stack }));
  const last = flow.timeline[4].stack;
  assert.equal(step(4, last[1]), 3);
  assert.equal(step(4, last[2]), 2);
  assert.equal(step(1, flow.timeline[1].stack[1]), 0);
  flow.timeline = [[a(5), main(2)], [a(6), main(2)]].map((stack) => ({ stack }));
  assert.equal(step(1, flow.timeline[1].stack[1]), -1);
});

test("The cards hold the routine's own variables, and SY as one structure only with SYST switched on", () => {
  const page = read("vscode/pages/visual-debug.html").replace(/\r\n/g, "\n");
  const block = (name) => { const from = page.indexOf("function " + name + "("); return page.slice(from, page.indexOf("\n}\n", from) + 2); };
  const names = (vars, syst) => new Function("flow", "$", "INITIAL", "groupOn", "recordedInitial", "var class3dTables = new Map();" + block("class3dRow") + block("class3dRows") + block("class3dText") + block("class3dCards") + block("class3dValues") + "return class3dValues;")(
    { timeline: [{ stack: [{ line: 1 }], vars }] }, (id) => ({ classList: { contains: () => id === "syst" && syst } }), {}, () => true, (v) => v.value === "0")(0).map((v) => v.name);
  const flat = [{ name: "Recorded values", children: [["SYST-SUBRC", "0"], ["SYST-DBCNT", "1"], ["SYST-TABIX", "1"], ["SYST-INDEX", "0"], ["LV_A", "5"]].map(([name, value]) => ({ name, value })) }];
  assert.deepEqual(names(flat, false), ["LV_A"]);
  assert.deepEqual(names(flat, true), ["LV_A", "SYST"]);
  const one = [{ name: "SY", children: [{ name: "SY", value: { SUBRC: "4", MSGID: "SD" } }] }, { name: "Locals", children: [{ name: "LV_A", value: "5" }] }];
  assert.deepEqual(names(one, false), ["LV_A"]);
  assert.deepEqual(names(one, true), ["LV_A", "SYST"]);
  const stop = (line, a, b) => ({ stack: [{ line }], vars: [{ name: "Recorded values", children: [{ name: "LV_A", value: a }, { name: "LV_B", value: b }] }] });
  const timeline = [stop(1, "5", "7"), stop(2, "5", "8"), stop(3, "5", "8")];
  const values = new Function("flow", "$", "INITIAL", "groupOn", "recordedInitial", "var class3dTables = new Map();" + block("class3dRow") + block("class3dRows") + block("class3dText") + block("class3dCards") + block("class3dValues") + "return class3dValues;")({ timeline }, () => ({ classList: { contains: () => false } }), {}, () => true, () => false);
  assert.deepEqual(values(0).map((v) => v.last), [false, false], "what was there on entry is no change");
  assert.deepEqual(values(2).map((v) => [v.name, v.text, v.from, v.last, v.fresh]), [["LV_B", "8", 1, true, false], ["LV_A", "5", 0, false, false]], "the latest change stays marked");
});

test("The history of a card lists every value of the variable in its routine with the step and line that set it", () => {
  const page = read("vscode/pages/visual-debug.html").replace(/\r\n/g, "\n");
  const block = (name) => { const from = page.indexOf("function " + name + "("); return page.slice(from, page.indexOf("\n}\n", from) + 2); };
  const line = (name) => { const from = page.indexOf("function " + name + "("); return page.slice(from, page.indexOf("\n", from)); };
  const stop = (name, at, value, depth = 1) => ({ cur: { owner: "ZCL_A", name }, at: { line: at }, stack: Array(depth).fill({}), vars: [{ name: "Recorded values", children: [{ name: "LS_A-X", value }] }] });
  const timeline = [stop("RUN", 1, "5"), stop("RUN", 2, "5"), stop("OTHER", 9, "77", 2), stop("RUN", 3, "8"), stop("RUN", 4, "9")];
  const history = new Function("flow", "var class3dTables = new Map();" + block("class3dRow") + block("class3dRows") + block("class3dText") + line("watchText") + line("watchRoutine") + block("recordedChanges") + block("class3dHistory") + "return class3dHistory;")({ timeline });
  assert.deepEqual(history({ name: "LS_A-X", at: 0, all: false }).map((r) => [r.stop, r.text, r.line]), [[0, "5", 1], [1, "8", 2], [3, "9", 3]]);
});

test("The fields of a structure share one card, the field changed last has its own, and a recorded table lists its rows", () => {
  const page = read("vscode/pages/visual-debug.html").replace(/\r\n/g, "\n");
  const block = (name) => { const from = page.indexOf("function " + name + "("); return page.slice(from, page.indexOf("\n}\n", from) + 2); };
  const cell = (NAME, VALUE) => ({ NAME, VALUE, AVAILABLE: true, IS_TABLE: false, ROWS_JSON: [] });
  const rows = JSON.stringify([[{ ...cell("", ""), AVAILABLE: false }, cell("-ID", "1 "), cell("-TEXT", "one")], [{ ...cell("", ""), AVAILABLE: false }, cell("-ID", "2 "), cell("-TEXT", "two")]]);
  const stop = (line, amount, currency) => ({ stack: [{ line }], vars: [{ name: "Recorded values", children: [{ name: "LS-AMOUNT", value: amount }, { name: "LS-CURRENCY", value: currency }, { name: "LT_ITEMS", value: rows }] }] });
  const make = (timeline) => new Function("flow", "$", "INITIAL", "groupOn", "recordedInitial", "var class3dTables = new Map();" + ["class3dRow", "class3dRows", "class3dText", "class3dCards", "class3dTable", "class3dValues"].map(block).join("\n") + "return { values: class3dValues, table: class3dTable };")(
    { timeline }, () => ({ classList: { contains: () => false } }), {}, () => true, (v) => v.value === "");
  const one = make([stop(1, "5", ""), stop(2, "8", "")]), cards = one.values(1);
  assert.deepEqual(cards.map((v) => [v.name, v.text, v.last, v.data]), [["LS-AMOUNT", "8", true, undefined], ["LS", "2 fields", false, "structure"], ["LT_ITEMS", "2 rows", false, "table"]]);
  assert.deepEqual(cards[1].fields.map((f) => [f.name, f.text]), [["LS-AMOUNT", "8"], ["LS-CURRENCY", "' '"]], "an initial field is listed too");
  assert.deepEqual(one.table(cards[2]), { names: ["ID", "TEXT"], rows: [["1", "one"], ["2", "two"]] });
  const both = make([stop(1, "5", ""), stop(2, "8", "EUR")]).values(1);
  assert.deepEqual([both[0].name, both[0].text, both[0].last], ["LS", "2 fields \u00b7 2 changed", true]);
});

test("The plate of a selection screen holds every event the run stood in", () => {
  const page = read("vscode/pages/visual-debug.html").replace(/\r\n/g, "\n"), from = page.indexOf("function flowSources(");
  const lines = ["REPORT z.", "AT SELECTION-SCREEN.", "  a = 1.", "AT SELECTION-SCREEN OUTPUT.", "  b = 1.", "START-OF-SELECTION.", "  c = 1."];
  const frames = [3, 5].map((line) => ({ program: "ZREP", include: "ZREP", unit: "%_SEL_SCREEN", url: "u", line })), shown = frames.map((f) => ({ stack: [f] }));
  const model = build(shown, false, null, (name) => /^Z/.test(name));
  new Function("texts", "norm", "window", page.slice(from, page.indexOf("\n}\n", from) + 2) + "return flowSources;")({ u: lines }, (x) => x, { vertexClass3d: { routineAt } })(model, null, shown);
  assert.deepEqual(model.sourceOf(model.methodOf(frames[0])), { first: 2, lines: lines.slice(1, 5) });
});
