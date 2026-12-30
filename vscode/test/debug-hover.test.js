"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { variableAt, sameRoutine, inlineTexts, valueOf, hoverText } = require("../debug-hover");

const source = `METHOD run.
  lo_mod->apply( EXPORTING iv_scenario = iv_own CHANGING cs_context = ls_context ).
  ls_context-amount = <ls_x>-y + me->mv_a. " iv_own
  SELECT amount FROM t INTO @DATA(ls_geo) WHERE id = @ls_context-id.
  ENDSELECT.
ENDMETHOD.
METHOD other.
  WRITE 'iv_own'.
ENDMETHOD.
WRITE lv_x.`;
const document = { version: 1, getText: () => source };
const at = (line, text, skip = 0) => { const row = source.split("\n")[line]; let from = row.indexOf(text); while (skip--) from = row.indexOf(text, from + 1);
  return variableAt(document, line, from)?.name ?? null; };

test("the variable under the mouse is found, and nothing else is taken for one", () => {
  assert.equal(at(1, "iv_own"), "IV_OWN");
  assert.equal(at(1, "iv_scenario"), null, "the formal parameter of the method called");
  assert.equal(at(1, "apply"), null);
  assert.equal(at(2, "ls_context"), "LS_CONTEXT");
  assert.equal(at(2, "amount"), "LS_CONTEXT-AMOUNT");
  assert.equal(at(2, "<ls_x>"), "<LS_X>");
  assert.equal(at(2, "y"), "<LS_X>-Y");
  assert.equal(at(2, "mv_a"), "ME->MV_A");
  assert.equal(at(2, "iv_own"), null, "a comment");
  assert.equal(at(3, "amount"), null, "a column");
  assert.equal(at(3, "ls_geo"), "LS_GEO");
  assert.equal(at(3, "id", 1), "LS_CONTEXT-ID");
  assert.equal(at(7, "iv_own"), null, "a literal");
});

test("only the routine the program stands in shows values", () => {
  assert.equal(sameRoutine(document, 1, 3), true);
  assert.equal(sameRoutine(document, 1, 7), false);
  assert.equal(sameRoutine(document, 9, 9), true);
  assert.equal(sameRoutine(document, 9, 1), false);
});

test("a hover writes a value, a structure by components and a table by its first rows", () => {
  const values = { ls_c: { amount: "8370,648", text: "  " }, lt_s: [{ no: 1 }, { no: 2 }], lo_a: { me: {}, INTERNAL_ID: 1, CONSTRUCTING: false, FRIENDS_ACCESS_INSTANCE: { mv_p: 5 }, mv_q: 6 }, "<ls>": "x" };
  assert.equal(hoverText("LS_C-AMOUNT", valueOf(values, ["LS_C", "AMOUNT"])), "LS_C-AMOUNT = 8370,648");
  assert.equal(hoverText("LS_C", valueOf(values, ["LS_C"])), "LS_C\n  amount = 8370,648\n  text = ''");
  assert.equal(hoverText("LT_S", valueOf(values, ["LT_S"])), "LT_S = [2 rows]\n  1  (no = 1)\n  2  (no = 2)");
  assert.equal(hoverText("LO_A", valueOf(values, ["LO_A"])), "LO_A\n  mv_q = 6\n  mv_p = 5");
  assert.equal(valueOf(values, ["LO_A", "MV_P"]), 5);
  assert.equal(valueOf(values, ["<LS>"]), "x");
  assert.equal(valueOf(values, ["LV_NONE"]), undefined);
});

test("beside the lines stand the single values of the routine, each variable once a line", () => {
  const values = { IV_OWN: "  ", "LS_CONTEXT": { amount: 5 }, "LS_CONTEXT-AMOUNT": 5, "LS_CONTEXT-ID": "x".repeat(60), "<LS_X>-Y": "1", LV_X: "elsewhere" };
  assert.deepEqual(inlineTexts(document, 2, one => values[one.name]), [
    { line: 1, text: "iv_own = ''" },
    { line: 2, text: "ls_context-amount = 5, <ls_x>-y = 1" },
    { line: 3, text: "ls_context-id = " + "x".repeat(39) + "…" }]);
  assert.deepEqual(inlineTexts({ version: 1, getText: () => "a = a + b." }, 0, () => 1), [{ line: 0, text: "a = 1, b = 1" }]);
});

test("the editor's menu watches a variable while Smart Debugger is open and switches the values in lines", () => {
  const { menus, commands } = require("../package.json").contributes;
  const when = id => menus["editor/context"].find(one => one.command === id)?.when;
  assert.match(when("vertex.watchVariable"), /vertex\.smartDebugger/);
  assert.match(when("vertex.showInlineValues"), /vertex\.debugPlace && !vertex\.inlineValues/);
  assert.match(when("vertex.hideInlineValues"), /vertex\.debugPlace && vertex\.inlineValues/);
  for (const id of ["vertex.watchVariable", "vertex.showInlineValues", "vertex.hideInlineValues"]) {
    assert.ok(commands.some(one => one.command === id));
    assert.equal(menus.commandPalette.find(one => one.command === id).when, "false");
  }
});
