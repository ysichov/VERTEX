"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const structure = require("../sap-structure"), { outline, callers, forModel, readLines, applyEdits, programOf } = structure;
const readClass = (data, ...rest) => structure.readClass(programOf(data), ...rest), readMethod = (data, ...rest) => structure.readMethod(programOf(data), ...rest);
const LIMIT = require("../tool-result").TEXT_BYTES;
const clas = (source, object_name = "ZCL_TEST") => ({ object_type: "CLAS", object_name, revision: "r1", source });
const prog = (source, object_name = "ZTEST") => ({ object_type: "PROG", object_name, revision: "r1", source });
const filler = count => Array.from({ length: count }, (_, i) => "    gv_total = gv_total + " + i + ". \"filler").join("\n");
const CLASS = `"! Totals.
CLASS zcl_test DEFINITION PUBLIC INHERITING FROM cl_not_here CREATE PUBLIC.
  PUBLIC SECTION.
    METHODS run.
    METHODS add IMPORTING iv_value TYPE i RETURNING VALUE(rv_sum) TYPE i.
  PRIVATE SECTION.
    DATA gv_total TYPE i.
    METHODS log.
ENDCLASS.
CLASS zcl_test IMPLEMENTATION.
  METHOD run.
    "log( ) in a comment is no call
    DATA(lv_icon) = icon_not_here.
    log( ). me->log( ).
    gv_total = add( 1 ).
  ENDMETHOD.
  METHOD add.
    rv_sum = gv_total + iv_value.
    write_out( text = icon_not_here ).
    lo_any->log( ).
    me->log( ).
  ENDMETHOD.
  METHOD log.
FILLER
  ENDMETHOD.
ENDCLASS.`;
const LARGE = CLASS.replace("FILLER", () => filler(900));

test("a large class comes as its structure: methods with lines and callers, and the definition", async () => {
  const view = await forModel("read_sap_object", { object_type: "CLAS", object_name: "ZCL_TEST" }, clas(LARGE), false);
  assert.equal(view.view, "structure"); assert.equal(view.source, undefined); assert.equal(view.revision, "r1");
  assert.equal(view.class, "ZCL_TEST"); assert.equal(view.inherits, "CL_NOT_HERE"); assert.equal(view.definition_lines, "2-9");
  assert.deepEqual(view.methods, ["RUN 11-16", "ADD 17-22, called by 1: RUN", "LOG 23-924, called by 2: RUN, ADD"]);
  assert.match(view.definition, /METHODS add IMPORTING iv_value/); assert.equal(view.definition_truncated, undefined);
  assert.ok(Buffer.byteLength(JSON.stringify(view)) < LIMIT); assert.doesNotMatch(JSON.stringify(view), /filler/);
  // SAPRead of an ADT server answers with the text alone.
  assert.deepEqual((await forModel("SAPRead", { type: "CLAS", name: "zcl_test" }, LARGE, false)).methods, view.methods);
});
test("small, narrowed and other reads stay as they are; the orchestrator keeps its limit for a class", async () => {
  const small = clas(CLASS.replace("FILLER", () => filler(30)));
  assert.equal(await forModel("read_sap_object", { object_type: "CLAS", object_name: "ZCL_TEST" }, small, false), small);
  assert.equal((await forModel("read_sap_object", { object_type: "CLAS", object_name: "ZCL_TEST" }, small, true)).view, "structure");
  const large = clas(LARGE);
  for (const args of [{ from_line: 3 }, { class_name: "X" }]) assert.equal(await forModel("read_sap_object", { object_type: "CLAS", object_name: "ZCL_TEST", ...args }, large, true), large);
  for (const args of [{ method: "RUN" }, { grep: "x" }, { lineStart: 1, lineEnd: 9 }, { type: "DDLS" }]) assert.equal(await forModel("SAPRead", { type: "CLAS", name: "ZCL_TEST", ...args }, LARGE, true), LARGE);
  assert.equal(await forModel("read_sap_method", { object_name: "ZCL_TEST" }, large, true), large);
});
test("a definition too long for one result says where it goes on, and the methods are never cut", async () => {
  const many = Array.from({ length: 900 }, (_, i) => "    DATA mv_attribute_number_" + i + " TYPE string.").join("\n");
  const view = await forModel("read_sap_object", { object_type: "CLAS", object_name: "ZCL_TEST" }, clas(LARGE.replace("    DATA gv_total TYPE i.", () => "    DATA gv_total TYPE i.\n" + many)), false);
  assert.equal(view.methods.length, 3); assert.ok(Buffer.byteLength(JSON.stringify(view)) < LIMIT);
  assert.equal(view.definition_truncated, "The definition continues at line " + (2 + view.definition.split("\n").length) + ".");
});

const PROGRAM = `REPORT ztest.
DATA gv_total TYPE i.
CLASS lcl_base DEFINITION.
  PUBLIC SECTION.
    METHODS show.
ENDCLASS.
CLASS lcl_app DEFINITION INHERITING FROM lcl_base.
  PUBLIC SECTION.
    METHODS main.
    METHODS show REDEFINITION.
ENDCLASS.
CLASS lcl_base IMPLEMENTATION.
  METHOD show.
    PERFORM fill.
  ENDMETHOD.
ENDCLASS.
CLASS lcl_app IMPLEMENTATION.
  METHOD main.
    show( ).
  ENDMETHOD.
  METHOD show.
    super->show( ).
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  DATA(lo_app) = NEW lcl_app( ).
  lo_app->main( ).
  PERFORM fill.
FORM fill.
${filler(900)}
ENDFORM.`;
test("a large program lists its classes, forms, event blocks and the lines outside them; calls are typed", async () => {
  const view = await forModel("read_sap_object", { object_type: "PROG", object_name: "ZTEST" }, prog(PROGRAM), false);
  assert.deepEqual(view.classes, ["LCL_BASE, definition 3-6, implementation 12-16, 1 methods: SHOW", "LCL_APP inherits LCL_BASE, definition 7-11, implementation 17-24, 2 methods: MAIN, SHOW"]);
  assert.deepEqual(view.forms, ["FILL 29-930"]);
  assert.deepEqual(view.blocks, ["START-OF-SELECTION 25-28"]); assert.deepEqual(view.other_lines, ["1-2"]);
  assert.deepEqual((await readClass(prog(PROGRAM), "lcl_app")).methods, ["MAIN 18-20", "SHOW 21-23"]);
  const app = await readClass(prog(PROGRAM), "lcl_app", true);
  assert.deepEqual(app.methods, ["MAIN 18-20, called by 1: START-OF-SELECTION", "SHOW 21-23, called by 1: MAIN"]);
  assert.deepEqual((await readClass(prog(PROGRAM), "LCL_BASE", true)).methods, ["SHOW 13-15, called by 1: LCL_APP=>SHOW"]);
  await assert.rejects(readClass(prog(PROGRAM), "LCL_OTHER"), /There is no class LCL_OTHER.*LCL_BASE, LCL_APP/);
});
test("a method is read by name in a class or a program, page by page, with its callers", async () => {
  const first = await readMethod(clas(CLASS), { method_name: "run", limit: 2 });
  assert.deepEqual([first.found, first.class_name, first.start_line, first.end_line, first.total_lines, first.next_line], [true, "ZCL_TEST", 11, 12, 6, 3]);
  const second = await readMethod(clas(CLASS), { method_name: "RUN", from_line: first.next_line });
  assert.equal(first.source + "\n" + second.source, CLASS.split("\n").slice(10, 16).join("\n")); assert.equal(second.next_line, null);
  assert.deepEqual((await readMethod(clas(CLASS), { method_name: "missing" })).available_methods, ["RUN", "ADD", "LOG"]);
  await assert.rejects(readMethod(prog(PROGRAM), { method_name: "SHOW" }), /several places: LCL_BASE, LCL_APP/);
  assert.equal((await readMethod(prog(PROGRAM), { method_name: "SHOW", class_name: "LCL_APP" })).start_line, 21);
  const fill = await readMethod(prog(PROGRAM), { method_name: "FILL", limit: 1, callers: true });
  assert.equal(fill.source, "FORM fill."); assert.deepEqual(fill.called_by, ["LCL_BASE=>SHOW", "START-OF-SELECTION"]); assert.equal(first.called_by, undefined);
});
test("a method is found whatever stands between its name and the full stop", async () => {
  const source = ["CLASS zcl IMPLEMENTATION.", "  METHOD constructor ##ADT_SUPPRESS_GENERATION.", "    a = 1.", "  ENDMETHOD.",
    "method READ by kernel module ab_kmRead.", "endmethod.", "  METHOD amdp BY DATABASE PROCEDURE FOR HDB", "      LANGUAGE SQLSCRIPT.", "  ENDMETHOD.", "  METHOD zif_a~go.", "  ENDMETHOD.", "ENDCLASS."].join("\n");
  const at = [];
  for (const method_name of ["CONSTRUCTOR", "READ", "AMDP", "zif_a~go"]) at.push((await readMethod(clas(source, "ZCL"), { method_name })).start_line);
  assert.deepEqual(at, [2, 5, 7, 10]);
});
test("lines are read as they stand and never above one result", () => {
  const part = readLines(prog(PROGRAM), 3, 4);
  assert.equal(part.source, PROGRAM.split("\n").slice(2, 6).join("\n")); assert.deepEqual([part.from_line, part.to_line, part.next_line], [3, 6, 7]);
  assert.ok(Buffer.byteLength(JSON.stringify(readLines(prog("x".repeat(300) + "\n" + PROGRAM.replaceAll("filler", "x".repeat(200))), 1, 500))) < LIMIT);
  assert.throws(() => readLines(prog(PROGRAM), 5000), /from_line must be 1/);
});

test("edits change only their parts: a method, a piece of the definition, a new method - and keep CRLF", async () => {
  const source = CLASS.replace("FILLER", "    gv_total = 0.").replaceAll("\n", "\r\n");
  const result = await applyEdits(clas(source), [
    { old_text: "    METHODS log.\n", new_text: "    METHODS log.\n    METHODS reset.\n" },
    { method_name: "log", new_text: "  METHOD log.\n    reset( ).\n  ENDMETHOD." },
    { method_name: "RUN", old_text: "gv_total = add( 1 ).", new_text: "gv_total = add( 2 )." },
    { method_name: "RESET", add_method: true, new_text: "  METHOD reset.\n    CLEAR gv_total.\n  ENDMETHOD." }]);
  const expected = CLASS.replace("FILLER", "    reset( ).").replace("add( 1 )", "add( 2 )").replace("    METHODS log.\n", "    METHODS log.\n    METHODS reset.\n")
    .replace(/ENDCLASS\.$/, "  METHOD reset.\n    CLEAR gv_total.\n  ENDMETHOD.\n\nENDCLASS.");
  assert.equal(result, expected.replaceAll("\n", "\r\n"));
});
test("an edit that is ambiguous, missing or would lose a method is refused by name", async () => {
  const data = clas(CLASS.replace("FILLER", "    gv_total = 0."));
  const refused = (edit, message) => assert.rejects(applyEdits(data, [].concat(edit)), message);
  await refused({ old_text: "me->log( ).", new_text: "" }, /occurs more than once/);
  await refused({ old_text: "not there", new_text: "" }, /was not found/);
  await refused({ method_name: "NOPE", new_text: "x" }, /no method NOPE/);
  await refused({ new_text: "x" }, /give method_name/);
  await refused({ method_name: "ADD", add_method: true, new_text: "x" }, /already exists/);
  await refused([{ method_name: "ADD", new_text: "  METHOD add.\n  ENDMETHOD." }, { method_name: "ADD", old_text: "iv_value", new_text: "1" }], /overlaps/);
  await refused({ method_name: "ADD", new_text: "  METHOD add.\n    rv_sum = 1." }, /afterwards/);
  await refused({ method_name: "ADD", new_text: "  METHOD plus.\n  ENDMETHOD." }, /missing: ZCL_TEST=>ADD.*new or double: ZCL_TEST=>PLUS/);
  assert.match(await applyEdits(prog(PROGRAM), [{ method_name: "SHOW", class_name: "LCL_APP", new_text: "  METHOD show.\n  ENDMETHOD." }]), /METHOD show\.\n {2}ENDMETHOD\.\nENDCLASS\.\nSTART/);
});

test("the outline holds where the words stand elsewhere too: comments, literals, components, deferred classes, AMDP", () => {
  const text = ["REPORT z.", "CLASS lcl_a DEFINITION DEFERRED.", "CLASS lcl_a DEFINITION LOAD.", "INCLUDE ztop.", "INITIALIZATION.", "  p_x = 'CLASS lcl_b DEFINITION.'.",
    "AT SELECTION-SCREEN ON VALUE-REQUEST FOR p_x.", "  \"METHOD no.", "*FORM no.", "  ls-form = 1.", "CLASS lcl_a DEFINITION \"#EC", "  FINAL.", "  PUBLIC SECTION.", "    METHODS: one, two.", "ENDCLASS.",
    "CLASS lcl_a IMPLEMENTATION.", "  METHOD one. form = 2. ENDMETHOD.", "  METHOD two BY DATABASE PROCEDURE FOR HDB LANGUAGE SQLSCRIPT.", "    select 'x.y' from dummy;", "  ENDMETHOD.", "ENDCLASS.",
    "FORM run TABLES pt.", "ENDFORM.", "MODULE pbo OUTPUT.", "ENDMODULE."].join("\n");
  const parts = outline(text);
  assert.deepEqual(parts.classes.map(c => [c.name, c.definition, c.implementation, c.methods.map(m => m.name + " " + m.from + "-" + m.to)]), [["LCL_A", [11, 15], [16, 21], ["ONE 17-17", "TWO 18-20"]]]);
  assert.deepEqual(parts.blocks.map(b => b.name + " " + b.from + "-" + b.to), ["INITIALIZATION 5-6", "AT SELECTION-SCREEN ON VALUE-REQUEST FOR P_X 7-10", "MODULE PBO 24-25"]);
  assert.deepEqual(parts.forms.map(f => f.name + " " + f.from + "-" + f.to), ["RUN 22-23"]); assert.deepEqual(parts.other, [[1, 4]]);
  assert.throws(() => outline("CLASS a IMPLEMENTATION.\n  METHOD b."), /starts in line 2 has no end/);
});
test("a program too large for a full map drops the names of its methods, then the lines, and says so", async () => {
  const many = (classes, methods) => "REPORT z.\n" + Array.from({ length: classes }, (_, c) => "CLASS lcl_number_" + c + " IMPLEMENTATION.\n" + Array.from({ length: methods }, (_, m) => "METHOD a_method_with_a_name_" + m + ".\nENDMETHOD.").join("\n") + "\nENDCLASS.").join("\n");
  const map = async source => forModel("read_sap_object", { object_type: "PROG", object_name: "Z" }, prog(source, "Z"), false);
  const short = await map(many(60, 30)), least = await map(many(700, 2));
  assert.match(short.left_out, /names of the methods/); assert.match(short.classes[0], /implementation 2-63, 30 methods$/);
  assert.match(least.left_out, /All lines, and the names of the methods/); assert.match(least.classes, /LCL_NUMBER_699 2$/);
  for (const view of [short, least]) assert.ok(Buffer.byteLength(JSON.stringify(view)) < LIMIT);
});
test("callers follow a superclass outside the source, a chain of references and a constructor", () => {
  const { callers: by } = callers({ type: "PROG", name: "Z", files: [{ file: "z.prog.abap", text: ["CLASS lcl_log DEFINITION.", "  PUBLIC SECTION.", "    METHODS constructor.", "    METHODS add.", "ENDCLASS.", "CLASS lcl_win DEFINITION INHERITING FROM cl_outside.", "  PUBLIC SECTION.", "    DATA mo_log TYPE REF TO lcl_log.",
    "    METHODS open.", "ENDCLASS.", "CLASS lcl_app DEFINITION.", "  PUBLIC SECTION.", "    DATA mo_win TYPE REF TO lcl_win.", "    METHODS go.", "ENDCLASS.", "CLASS lcl_log IMPLEMENTATION.", "  METHOD constructor.", "  ENDMETHOD.", "  METHOD add.", "  ENDMETHOD.", "ENDCLASS.",
    "CLASS lcl_win IMPLEMENTATION.", "  METHOD open.", "    CREATE OBJECT mo_log.", "  ENDMETHOD.", "ENDCLASS.", "CLASS lcl_app IMPLEMENTATION.", "  METHOD go.", "    mo_win->mo_log->add( ).", "    mo_win->open( ).", "  ENDMETHOD.", "ENDCLASS."].join("\n") }] });
  assert.deepEqual(by, { "LCL_LOG=>CONSTRUCTOR": ["LCL_WIN=>OPEN"], "LCL_LOG=>ADD": ["LCL_APP=>GO"], "LCL_WIN=>OPEN": ["LCL_APP=>GO"] });
});
