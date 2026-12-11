"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { hits } = require("../local-watchpoint");

test("a watched component stops only when that component changes", () => {
  const point = [{ id: "W", name: "LS_VAR-COUNT" }];
  const first = { changed: { LS_VAR: { count: 1, label: "A" } } };
  const otherField = { changed: { LS_VAR: { count: 1, label: "B" } } };
  const count = { changed: { LS_VAR: { count: 2, label: "B" } } };
  assert.equal(hits(otherField, [first], point).length, 0);
  assert.equal(hits(count, [first, otherField], point)[0].id, "W");
});

test("a floating number with a decimal comma is compared as a number", () => {
  const before = { changed: { LS_VAR: { amount: "0" } } }, after = { changed: { LS_VAR: { amount: "11302,0036" } } };
  const at = condition => hits(after, [before], [{ id: "W", name: "LS_VAR-AMOUNT", condition: "LS_VAR-AMOUNT " + condition }]).length;
  assert.equal(at("> 10"), 1);
  assert.equal(at("> 11302.5"), 0);
});

test("a value followed under several names stops once, whichever name gets it first", () => {
  const points = [{ id: "1", name: "LS_RESULT-AMOUNT", condition: "LS_RESULT-AMOUNT > 10" },
    { id: "2", name: "LS_CONTEXT-AMOUNT", condition: "LS_CONTEXT-AMOUNT > 10", group: "LS_RESULT-AMOUNT" },
    { id: "3", name: "CS_CONTEXT-AMOUNT", condition: "CS_CONTEXT-AMOUNT > 10", group: "LS_RESULT-AMOUNT" }];
  const run = (points, steps) => steps.map(([name, amount]) => ({ changed: { [name]: { amount } } }))
    .flatMap((record, i, all) => hits(record, all.slice(0, i), points).map(point => i + ":" + point.id));
  assert.deepEqual(run(points, [["ls_context", "0"], ["cs_context", "0"], ["cs_context", "8370,648"], ["ls_context", "8370,648"],
    ["cs_context", "9000"], ["ls_context", "9000"], ["ls_result", "9000"]]), ["2:3", "4:3"]);
  // Gone from a name that held it, the same value is new again.
  assert.deepEqual(run(points, [["cs_context", "50"], ["ls_context", "50"], ["cs_context", "0"], ["cs_context", "50"]]), ["0:3", "3:3"]);
  // Without a condition the initial value of a declaration is no new value either.
  const any = points.map(({ condition, ...point }) => point);
  assert.deepEqual(run(any, [["cs_context", "50"], ["ls_result", "0"], ["ls_result", "50"]]), ["0:3"]);
  // Names watched apart stop apart.
  const apart = points.map(({ group, ...point }) => point);
  assert.deepEqual(run(apart, [["cs_context", "50"], ["ls_context", "50"]]), ["0:3", "1:2"]);
});

test("a conditional watchpoint stops only when the new value reaches its target", () => {
  const point = [{ id: "W", name: "LS_VAR-COUNT", condition: "LS_VAR-COUNT >= 10" }];
  const before = { changed: { LS_VAR: { count: 8 } } };
  const below = { changed: { LS_VAR: { count: 9 } } };
  const reached = { changed: { LS_VAR: { count: 10 } } };
  assert.equal(hits(below, [before], point).length, 0);
  assert.equal(hits(reached, [before, below], point)[0].id, "W");
});
