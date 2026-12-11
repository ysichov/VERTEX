"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { columnOf } = require("../open-tab");

const tab = uri => ({ input: uri && { uri: { toString: () => uri } } });
const window = groups => ({ window: { tabGroups: { all: groups.map(([viewColumn, uris, active, isActive]) => {
  const tabs = uris.map(tab); return { viewColumn, tabs, activeTab: tabs[active], isActive: !!isActive }; }) } } });

test("a source is shown in the tab it is open in, also when another tab covers it", () => {
  const groups = [[1, ["vertex-sap:/a", null], 1, true], [2, ["vertex-sap:/b"], 0]];
  assert.equal(columnOf(window(groups), "vertex-sap:/a"), 1);
  assert.equal(columnOf(window(groups), { toString: () => "vertex-sap:/b" }), 2);
  assert.equal(columnOf(window(groups), "vertex-sap:/c"), undefined);
});

test("of several tabs of a source the one in sight is taken, then the one in the active column", () => {
  assert.equal(columnOf(window([[1, ["a", "b"], 1, true], [2, ["a"], 0]]), "a"), 2);
  assert.equal(columnOf(window([[1, ["a", "b"], 1], [2, ["a", "b"], 1, true]]), "a"), 2);
});
