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
