"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

test("a refreshed Request context window keeps the open tile and cuts a vanished one", () => {
  const source = fs.readFileSync(path.join(__dirname, "../request-context-panel.js"), "utf8");
  const start = source.indexOf("function contextGroups(){");
  const code = source.slice(start, source.indexOf("function renderToggles(){", start));
  const history = { key: "history", label: "Previous conversation", size: 40, text: "{}" };
  const entries = [
    { label: "Message 1 · user", size: 20 },
    { label: "Grep", size: 20, isToolResult: true }
  ];
  const context = {
    rows: [{ key: "rules", label: "Project rules", size: 30 }, history],
    selectedGroup: "Tool results",
    children: row => (row === history ? entries : row.children || []),
    sectionTiles: () => []
  };
  vm.runInNewContext(code, context);

  const labels = trail => context.restoreTrail(trail).map(item => item.label);
  assert.deepEqual(labels([]), []);
  // A tile opened from the overview belongs to the selected group.
  assert.deepEqual(labels(["Grep"]), ["Grep"]);
  assert.deepEqual(labels(["Tool results", "Grep"]), ["Tool results", "Grep"]);
  // The next turn drops that tool result: the trail is cut there, not reset to the overview.
  entries.pop();
  assert.deepEqual(labels(["Tool results", "Grep"]), ["Tool results"]);
  assert.deepEqual(labels(["Grep"]), []);
});

test("a live measurement re-reads only the history block", () => {
  const panel = require("../request-context-panel");
  const previous = [
    { key: "rules", label: "Project rules", size: 30, text: "[]" },
    { key: "history", label: "Previous conversation", size: 10, text: "[]" }
  ];
  const asked = [];
  const ask = { previewRequestContext: key => { asked.push(key); return '["one","two"]'; } };
  const rows = panel.liveSnapshot(ask, previous, { topicView: "all" });
  assert.deepEqual(asked, ["history"]);
  assert.equal(rows[0], previous[0]);
  assert.equal(rows[1].size, 13);
  // An edited history block is the user own text and stays as it is.
  assert.equal(panel.liveSnapshot(ask, previous, { edits: { history: "x" }, topicView: "all" })[1], previous[1]);
  // Without a full measurement to build on there is nothing to update.
  assert.equal(panel.liveSnapshot(ask, null, { topicView: "all" }), null);
  assert.equal(panel.liveSnapshot(ask, [], { topicView: "all" }), null);
  const failing = { previewRequestContext: () => { throw new Error("no history"); } };
  assert.equal(panel.liveSnapshot(failing, previous, { topicView: "all" })[1].error, "no history");
});

test("only the items added by the last measurement are marked as arrived", () => {
  const source = fs.readFileSync(path.join(__dirname, "../request-context-panel.js"), "utf8");
  const start = source.indexOf("let seenItems = null, arrived = new Set();");
  const code = source.slice(start, source.indexOf("function contextGroups(){", start));
  let entries = [{ exclusionId: "m:1" }, { exclusionId: "t:1" }];
  const context = { rows: [{ key: "history" }], children: () => entries };
  vm.runInNewContext(code + "globalThis.justArrived=justArrived;", context);

  context.markArrivals();
  // The first measurement is the baseline; opening the window must not paint everything.
  assert.equal(context.justArrived({ exclusionId: "t:1" }), false);
  entries = [...entries, { exclusionId: "t:2" }];
  context.markArrivals();
  assert.equal(context.justArrived({ exclusionId: "t:2" }), true);
  assert.equal(context.justArrived({ exclusionId: "t:1" }), false);
  // A measurement that adds nothing clears the mark.
  context.markArrivals();
  assert.equal(context.justArrived({ exclusionId: "t:2" }), false);
  // A system block carries no identity of its own and is never marked.
  assert.equal(context.justArrived({ key: "rules" }), false);
});
