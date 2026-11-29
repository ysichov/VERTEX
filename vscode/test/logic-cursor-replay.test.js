"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const html = fs.readFileSync(path.join(__dirname, "../../org.vertex.abap.ui/resources/metrics.html"), "utf8");

test("replaying the editor cursor after drawing does not replace the method selected in Parts", () => {
  const start = html.indexOf("function sdeCodeCursor(value){"), end = html.indexOf(" if(!value.replay)latestCodeCursor=value;", start);
  const source = html.slice(start, end) + "\n}";
  const opened = [], context = { mode: "scheme", loadedObject: "ZCL_X", schemeWritten: null,
    units: [{ unit_name: "OLD", line_from: 10, line_to: 20 }], shownUnit: { name: "NEW" },
    openUnit: (...args) => opened.push(args), latestCodeCursor: null };
  vm.createContext(context); vm.runInContext(source, context);
  context.sdeCodeCursor({ name: "ZCL_X", line: 15, replay: true });
  assert.equal(opened.length, 0);
  context.sdeCodeCursor({ name: "ZCL_X", line: 15 });
  assert.equal(opened.length, 1);
  assert.equal(opened[0][0].unit_name, "OLD");
  assert.equal(opened[0][1], true);
});

test("Calls follows editor movement and marks the matching method in Parts", () => {
  const start = html.indexOf("function sdeCodeCursor(value){"), end = html.indexOf(" if(!value.replay)latestCodeCursor=value;", start);
  const opened = [], marked = [], context = { mode: "calls", loadedObject: "ZCL_X", schemeWritten: null,
    units: [{ unit_name: "ZCL_X=>RUN", unit_type: "METHOD", line_from: 10, line_to: 20 }],
    callStart: { name: "ZCL_X=>OLD", type: "METHOD" }, chosenKey: "", latestCodeCursor: null,
    partKeyOf: value => value.split("=>").pop(), sdePartShown: key => marked.push(key), setCallStart: value => { context.callStart = value; opened.push(value); } };
  vm.createContext(context); vm.runInContext(html.slice(start, end) + "\n}", context);
  context.sdeCodeCursor({ name: "ZCL_X", line: 15 });
  assert.deepEqual(marked, ["RUN"]);
  assert.equal(opened[0].name, "ZCL_X=>RUN");
  context.sdeCodeCursor({ name: "ZCL_X", line: 16 });
  assert.equal(opened.length, 1);
});
