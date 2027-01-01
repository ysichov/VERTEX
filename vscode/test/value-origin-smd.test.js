"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const { analyze } = require("../value-origin"), { smdPath, pathCopied, smdPathOf } = require("../value-origin-smd"), view = require("../value-origin-view");
const { pathRows, siteRows } = require("../value-origin-points");

const program = { id: "p", name: "ZREP", objectName: "ZREP", objectType: "PROG", include: "main", text: ["REPORT zrep.", "PARAMETERS p_in TYPE i.", "DATA gv_sum TYPE i.", "", "START-OF-SELECTION.",
  "  gv_sum = zcl_calc=>total( p_in ).", "  WRITE gv_sum."].join("\n") };
const calc = { id: "c", name: "ZCL_CALC", objectName: "ZCL_CALC", objectType: "CLAS", include: "main", text: ["CLASS zcl_calc DEFINITION PUBLIC.", "  PUBLIC SECTION.", "    CLASS-METHODS total IMPORTING iv TYPE i RETURNING VALUE(rv) TYPE i.", "ENDCLASS.",
  "CLASS zcl_calc IMPLEMENTATION.", "  METHOD total.", "    IF   iv = 0.", "      RETURN.", "    ENDIF.", "    rv = iv * 2.", "  ENDMETHOD.", "ENDCLASS."].join("\n") };
const sources = [program, calc], graph = () => analyze(sources, { source: "p", variable: "gv_sum", line: 7 });

test("the path for Smart Debugger names places as the SAP debugger does", () => {
  const path = smdPath(graph(), sources), lines = path.text.split("\r\n");
  assert.deepEqual(lines.slice(0, 2), ["smd-path/1", "value GV_SUM"]);
  const unit = name => { const at = lines.indexOf("unit " + name); assert(at > 0, name); const end = lines.findIndex((line, i) => i > at && !/^(vars|line|last) /.test(line)); return lines.slice(at + 1, end); };
  assert.deepEqual(unit("ZREP!START-OF-SELECTION"), ["vars GV_SUM", "vars P_IN", "last 6", "line 6 | gv_sum = zcl_calc=>total( p_in )."], "a program's own lines; the declaration of a parameter is no statement");
  assert.deepEqual(unit("ZCL_CALC!TOTAL"), ["vars IV", "vars RV", "last 5", "line 2 | IF iv = 0.", "line 5 | rv = iv * 2."], "a method's lines count from METHOD, with the early exit above the value");
  assert.equal(path.statements, 3);
  assert.equal(pathCopied(path), "Path copied: 3 statements");
});

test("a routine Smart Debugger could not find is named, not left out in silence", () => {
  const other = { ...calc, objectType: "FUGR" };
  const path = smdPath(analyze([program, other], { source: "p", variable: "gv_sum", line: 7 }), [program, other]);
  assert.match(pathCopied(path), /Not in it, Smart Debugger cannot find them: ZCL_CALC->TOTAL/);
  const alone = { ...program, objectType: "FUGR" };
  assert.throws(() => smdPath(analyze([alone], { source: "p", variable: "gv_sum", line: 7 }), [alone]), /no statement Smart Debugger could stop at/);
});

test("the page offers the path only where the host can copy it", () => {
  const g = graph(); g.codeFlow = { rows: pathRows(g, sources), sites: siteRows(g, sources) };
  assert.doesNotMatch(view.html(g, "n"), /id="copy-smd-path"/);
  g.smdPathOffered = true;
  assert.match(view.html(g, "n"), /id="copy-smd-path"[^>]*>Copy path for Smart Debugger</);
});

test("the walk may go on to the end of a loop round the path, not further", () => {
  const loop = { ...program, text: ["REPORT zrep.", "DATA gv_sum TYPE i.", "START-OF-SELECTION.", "  DO 3 TIMES.", "    gv_sum = gv_sum + 1.", "    WRITE 'x'.", "  ENDDO.", "  DO 2 TIMES.", "    WRITE 'y'.", "  ENDDO.", "  WRITE gv_sum."].join("\n") };
  assert.match(smdPath(analyze([loop], { source: "p", variable: "gv_sum", line: 11 }), [loop]).text, /\r\nlast 7\r\n/);
});

test("VERTEX Smart Debugger copies the path of the chosen value, not of another one analysed since", () => {
  assert.throws(() => smdPathOf(null, null, ""), /Choose the value in Variables first/);
  assert.throws(() => smdPathOf(null, null, "gv_sum"), /Press Analyze flow path for GV_SUM first/);
  assert.throws(() => smdPathOf(graph(), sources, "p_in"), /Press Analyze flow path for P_IN first/);
  const path = smdPathOf(graph(), sources, "gv_sum");
  assert.match(path.text, /^smd-path\/1/);
  assert.equal(path.said, "Path copied: 3 statements");
});
