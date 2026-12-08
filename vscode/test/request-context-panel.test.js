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
