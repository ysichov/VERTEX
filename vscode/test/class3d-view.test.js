"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { routineAt, rowOf, stackOf, stackPose, fanPoses, inside, pieces } = require("../../org.vertex.abap.ui/resources/vertex-class3d.js");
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

test("The whole stack is fitted into the view from its side, every card with its heading free", () => {
  for (const n of [1, 2, 12, 60]) for (const view of [{ w: 1200, h: 800 }, { w: 420, h: 300 }]) {
    const poses = fanPoses(n, 900, 500, view); assert.equal(poses.length, n);
    for (const [k, p] of poses.entries()) {
      const xs = [p.x, p.x + p.sx * 900], ys = [p.y, p.y + p.skew * 900, p.y + p.sy * 500, p.y + p.skew * 900 + p.sy * 500];
      assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= view.w && Math.min(...ys) >= 0 && Math.max(...ys) <= view.h, n + " cards, card " + k);
      if (k) assert.ok(p.x > poses[k - 1].x && p.y < poses[k - 1].y && p.sy < poses[k - 1].sy);
    }
    assert.ok(poses[n - 1].y - 0.5 * 500 * poses[n - 1].sy >= 0, "a raised card is seen too");
  }
});

test("The stack of a stop is read outermost first, without the frames the filter hides", () => {
  const a = { program: "ZCL_DEMO", unit: "RUN", unitType: "METHOD", line: 5 }, sap = { program: "CL_SAP", unit: "SHOW", unitType: "METHOD", line: 1 }, b = { program: "ZCL_DEMO", unit: "PARSE", unitType: "METHOD", line: 9 };
  const stop = { stack: [b, sap, a] }, model = build([stop], false, null, (name) => /^Z/.test(name));
  assert.deepEqual(stackOf(model, stop).map((f) => [f.method.m, f.line]), [["RUN", 5], ["PARSE", 9]]);
  assert.deepEqual(stackOf(model, undefined), []);
});

test("Every caller stands higher and smaller behind the front card; what is deeper than four is not seen", () => {
  const front = { x: 40, y: 200, w: 900 }; let last = stackPose(0, front, 44); assert.deepEqual([last.x, last.y, last.sx, last.a], [40, 200, 1, 1]);
  for (let k = 1; k <= 4; k++) { const p = stackPose(k, front, 44); assert.ok(p.y < last.y && p.sx < last.sx && p.x > last.x); assert.ok(last.y - p.y > 30, "its heading is free"); assert.equal(p.a, 1); last = p; }
  assert.deepEqual(stackPose(9, front, 44), { ...last, a: 0 });
});

test("A point of the view leads back to the point of a slanted card", () => {
  const p = { x: 100, y: 50, sx: 0.6, sy: 0.75, skew: 0.12 }, { u, v } = inside(p, 100 + 0.6 * 300, 50 + 0.12 * 300 + 0.75 * 80);
  assert.ok(Math.abs(u - 300) < 1e-9 && Math.abs(v - 80) < 1e-9);
});

test("A line of ABAP is cut into coloured pieces that keep their columns", () => {
  const line = "  WRITE 'a b' && get( 12 ). \" note", list = pieces(line);
  for (const [at, text] of list) assert.equal(line.slice(at, at + text.length), text);
  assert.deepEqual(list.filter(([, , kind]) => kind !== "text").map(([, text, kind]) => [text, kind]), [["WRITE", "keyword"], ["'a b'", "string"], ["get", "call"], ["12", "literal"], ["\" note", "comment"]]);
});

test("Both debugger hosts offer the stack without a setting and ship its file", () => {
  const pages = ["vscode/pages/visual-debug.html", "org.vertex.abap.ui/assistant/visual-debug.html"].map(read);
  assert.equal(pages[0], pages[1]);
  assert.match(pages[0], /<button id="class3d"[^>]*>Stack</);
  assert.doesNotMatch(pages[0], /\$\("class3d"\)\.hidden/);
  assert.match(pages[0], /vertexClass3d\.mount\(\$\("class3dView"\),\{/);
  for (const file of ["vscode/extension.js", "vscode/package.js", "org.vertex.abap.ui/src/org/vertex/abap/ui/DebugMonitorView.java"]) assert.match(read(file), /vertex-class3d\.js/);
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

test("A step does not set the size of the canvas again: that wipes it for one frame", () => {
  let wiped = 0, frames = []; const sizes = {};
  const context = new Proxy({}, { get: (o, k) => k in o ? o[k] : k === "measureText" ? (t) => ({ width: t.length * 8 }) : k === "getImageData" ? () => ({ data: [30, 30, 30, 255] }) : k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}, set: (o, k, v) => { o[k] = v; return true; } });
  const element = (tag) => { const e = { style: {}, setAttribute() {}, addEventListener() {}, remove() {}, focus() {}, getContext: () => context };
    if (tag === "canvas") for (const k of ["width", "height"]) Object.defineProperty(e, k, { get: () => sizes[k], set: (v) => { sizes[k] = v; wiped++; } }); return e; };
  const doc = { createElement: element, documentElement: {}, body: {} }, host = Object.assign(element("div"), { ownerDocument: doc, clientWidth: 900, clientHeight: 700, prepend() {}, append() {} });
  const old = {}, fakes = { getComputedStyle: () => ({ getPropertyValue: () => "", backgroundColor: "" }), ResizeObserver: class { observe() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame() {} };
  for (const k of Object.keys(fakes)) { old[k] = globalThis[k]; globalThis[k] = fakes[k]; }
  try {
    const group = { c: "ZCL_A", ms: [] }, m = (k) => ({ k, m: k, kind: "METHOD", group, source: { first: 1, lines: ["METHOD " + k + ".", "  a = 1.", "ENDMETHOD."] } }), a = m("A"), b = m("B"); group.ms.push(a, b);
    const view = require("../../org.vertex.abap.ui/resources/vertex-class3d.js").mount(host, { source: (x) => x.source });
    view.setModel({ groups: [group], events: [] }); view.sync({ step: 0, stack: [{ method: a, line: 2 }] }); const before = wiped;
    for (const stack of [[a, b], [a], [a, b]]) { view.sync({ step: 1, stack: stack.map((method) => ({ method, line: 2 })), playing: true }); frames.splice(0).forEach((f) => f()); }
    assert.equal(wiped, before); view.dispose();
  } finally { Object.assign(globalThis, old); }
});
