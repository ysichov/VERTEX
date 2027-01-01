"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("../sap-program"), { revision } = require("../sap-code");
const { forModel, showProgram, readClass, readMethod } = require("../sap-structure");
const LIMIT = require("../tool-result").TEXT_BYTES;
const filler = Array.from({ length: 900 }, (_, i) => "  gv_total = gv_total + " + i + ". \"filler").join("\n");

const REPORT = {
  ZREP: "REPORT zrep.\nINCLUDE zrep_top.\nINCLUDE <icon>.\nINCLUDE zrep_c01.\nINCLUDE zrep_f01.\nINCLUDE zrep_gone.\nSTART-OF-SELECTION.\n  PERFORM fill.\n  go_app->run( ).",
  ZREP_TOP: "INCLUDE zrep_typ.\nCLASS lcl_app DEFINITION.\n  PUBLIC SECTION.\n    METHODS run.\n    METHODS stop.\nENDCLASS.\nDATA go_app TYPE REF TO lcl_app.\nDATA gv_total TYPE i.",
  ZREP_TYP: "TYPES: BEGIN OF ty_row.\n  INCLUDE TYPE sy.\nTYPES: END OF ty_row.",
  ZREP_C01: "CLASS lcl_app IMPLEMENTATION.\n  METHOD run.\n    PERFORM fill.\n    stop( ).\n  ENDMETHOD.\n  METHOD stop.\n  ENDMETHOD.\nENDCLASS.",
  ZREP_F01: "FORM fill.\n" + filler + "\n  go_app->stop( ).\nENDFORM."
};
function system(given, { group = "", modules = [] } = {}) {
  const asked = [], sources = { ...given };
  const text = name => { if (!(name in sources)) throw new Error("404 " + name); return sources[name]; };
  return { asked, sources, query: async () => ({ values: modules.map(FUNCNAME => ({ FUNCNAME })) }), api: {
    async execute(_tool, { object_type, object_name, include = "main" }) { asked.push(object_name + (include === "main" ? "" : ":" + include));
      const source = text(object_name + (include === "main" ? "" : ":" + include));
      return { object_type, object_name, include, source, revision: revision(source), includes: Object.keys(sources).filter(key => key.startsWith(object_name + ":")).map(key => key.split(":")[1]).concat("main") }; },
    async sourceAt(url) { const parts = url.split("/"), name = decodeURIComponent(parts.at(-3)).toUpperCase(), key = name === group ? "SAPL" + group : name; asked.push(key); return text(key); } } };
}
const report = (args = {}) => ({ object_type: "PROG", object_name: "ZREP", ...args });

test("a report is read with its includes, nested ones too; one that cannot be read is named", async () => {
  const sap = system(REPORT), args = report(), main = { ...args, source: REPORT.ZREP, revision: "r" };
  const view = await forModel("read_sap_object", args, main, false, rest => load(sap.api, sap.query, { ...rest, whole: true }));
  assert.equal(view.view, "structure"); assert.deepEqual(view.not_read, ["ZREP_GONE: 404 ZREP_GONE"]);
  assert.deepEqual(view.parts, ["ZREP 9 lines", "ZREP_TOP 8 lines", "ZREP_C01 8 lines", "ZREP_F01 903 lines", "ZREP_TYP 3 lines"]);
  assert.deepEqual(view.classes, ["LCL_APP, definition ZREP_TOP 2-6, implementation ZREP_C01 1-8, 2 methods: RUN, STOP"]);
  assert.deepEqual(view.forms, { ZREP_F01: ["FILL 1-903"] }); assert.deepEqual(view.blocks, { ZREP: ["START-OF-SELECTION 7-9"] });
  assert.equal(view.other_lines.ZREP_TYP, "1-3"); assert.match(view.note, /object_type INCL/);
  // Another program's map is asked for only where there are includes.
  const plain = { object_type: "PROG", object_name: "ZP", source: "REPORT zp." };
  assert.equal(await forModel("read_sap_object", { object_type: "PROG", object_name: "ZP" }, plain, false, () => assert.fail("no includes")), plain);
});
test("a small report comes whole, every part with the revision it is changed with", async () => {
  const sap = system({ ...REPORT, ZREP_F01: "FORM fill.\nENDFORM.", ZREP_GONE: "*" }), all = showProgram(await load(sap.api, sap.query, report({ whole: true })));
  assert.deepEqual(all.parts.map(part => part.object_type + " " + part.object_name), ["PROG ZREP", "INCL ZREP_TOP", "INCL ZREP_C01", "INCL ZREP_F01", "INCL ZREP_GONE", "INCL ZREP_TYP"]);
  assert.equal(all.parts[3].source, "FORM fill.\nENDFORM."); assert.equal(all.parts[3].revision, revision("FORM fill.\nENDFORM."));
});
test("a method, form or class is found in whatever include it is, and the second read fetches only that include", async () => {
  const sap = system(REPORT), read = args => load(sap.api, sap.query, report(args)).then(program => readMethod(program, args));
  const run = await read({ method_name: "RUN" });
  assert.deepEqual([run.object_type, run.object_name, run.program, run.class_name, run.start_line], ["INCL", "ZREP_C01", "ZREP", "LCL_APP", 2]); assert.equal(run.revision, revision(REPORT.ZREP_C01));
  sap.asked.length = 0;
  assert.equal((await read({ method_name: "RUN" })).object_name, "ZREP_C01"); assert.deepEqual(sap.asked, ["ZREP_C01"]);
  // Moved meanwhile: the remembered place no longer has it, so the program is read again.
  sap.sources.ZREP_C01 = "* empty"; sap.sources.ZREP_F01 = REPORT.ZREP_C01;
  assert.equal((await read({ method_name: "RUN" })).object_name, "ZREP_F01");
  assert.equal((await read({ method_name: "NOPE" })).found, false);
});
test("callers reach over includes", async () => {
  const sap = system(REPORT), args = report({ class_name: "LCL_APP", whole: true }), view = await readClass(await load(sap.api, sap.query, args), "LCL_APP", true);
  assert.deepEqual(view.methods, ["RUN ZREP_C01 2-5, called by 1: START-OF-SELECTION", "STOP ZREP_C01 6-7, called by 2: RUN, FILL"]);
  assert.equal(view.definition_lines, "ZREP_TOP 2-6"); assert.match(view.definition, /METHODS stop/);
  const fill = await readMethod(await load(sap.api, sap.query, report({ whole: true })), { method_name: "FILL", limit: 1, callers: true });
  assert.deepEqual(fill.called_by.sort(), ["LCL_APP=>RUN", "START-OF-SELECTION"]);
});

const GROUP = { SAPLZGRP: "INCLUDE lzgrptop.\nINCLUDE lzgrpuxx.\nINCLUDE lzgrpf01.", LZGRPTOP: "FUNCTION-POOL zgrp.\nDATA gv_total TYPE i.", LZGRPF01: "FORM sum.\n" + filler + "\nENDFORM.",
  Z_ONE: "FUNCTION z_one\n  IMPORTING\n    iv_a TYPE i.\n  PERFORM sum.\n  CALL FUNCTION 'Z_TWO'.\nENDFUNCTION.", Z_TWO: "FUNCTION z_two.\n  PERFORM sum.\nENDFUNCTION." };
test("a function group is mapped with its modules and includes; a module keeps its own lines", async () => {
  const sap = system(GROUP, { group: "ZGRP", modules: ["Z_ONE", "Z_TWO"] }), args = { object_type: "FUGR", object_name: "zgrp" };
  const view = showProgram(await load(sap.api, sap.query, args));
  assert.deepEqual(view.blocks, { Z_ONE: ["FUNCTION Z_ONE 1-6"], Z_TWO: ["FUNCTION Z_TWO 1-3"] }); assert.deepEqual(view.forms, { LZGRPF01: ["SUM 1-902"] });
  const two = await readMethod(await load(sap.api, sap.query, { ...args, whole: true }), { method_name: "z_two", callers: true });
  assert.deepEqual([two.object_type, two.object_name, two.program, two.called_by], ["FUNC", "Z_TWO", "ZGRP", ["FUNCTION Z_ONE"]]);
  const sum = await readMethod(await load(sap.api, sap.query, { ...args, whole: true }), { method_name: "SUM", limit: 1, callers: true });
  assert.deepEqual(sum.called_by, ["FUNCTION Z_ONE", "FUNCTION Z_TWO"]);
  const one = { ...args, method_name: "Z_ONE" };
  assert.match((await readMethod(await load(sap.api, sap.query, one), one)).source, /^FUNCTION z_one\n {2}IMPORTING/);
  sap.asked.length = 0; await load(sap.api, sap.query, one); assert.deepEqual(sap.asked, ["Z_ONE"]);
});

test("a large local include of a class is mapped, and callers come from all includes of the class", async () => {
  const sap = system({ ZCL_A: "CLASS zcl_a DEFINITION PUBLIC.\n  PUBLIC SECTION.\n    METHODS go.\nENDCLASS.\nCLASS zcl_a IMPLEMENTATION.\n  METHOD go.\n    DATA lo TYPE REF TO lcl_help.\n    lo->run( ).\n  ENDMETHOD.\nENDCLASS.",
    "ZCL_A:definitions": "CLASS lcl_help DEFINITION.\n  PUBLIC SECTION.\n    METHODS run.\n    DATA gv_total TYPE i.\nENDCLASS.",
    "ZCL_A:implementations": "CLASS lcl_help IMPLEMENTATION.\n  METHOD run.\n" + filler + "\n  ENDMETHOD.\nENDCLASS.",
    "ZCL_A:testclasses": "CLASS ltc_a DEFINITION FOR TESTING.\n  PRIVATE SECTION.\n    METHODS first FOR TESTING.\nENDCLASS.\nCLASS ltc_a IMPLEMENTATION.\n  METHOD first.\n    DATA lo TYPE REF TO lcl_help.\n    lo->run( ).\n  ENDMETHOD.\nENDCLASS." });
  const args = { object_type: "CLAS", object_name: "ZCL_A", include: "implementations" }, raw = await sap.api.execute("", args);
  const view = await forModel("read_sap_object", args, raw, false, () => assert.fail("a class has no INCLUDE statements"));
  assert.deepEqual(view.classes, ["LCL_HELP, implementation 1-904, 1 methods: RUN"]); assert.equal(view.include, "implementations");
  const help = await readClass(await load(sap.api, sap.query, { ...args, whole: true }), "LCL_HELP", true);
  assert.deepEqual(help.methods, ["RUN implementations 2-903, called by 2: ZCL_A=>GO, LTC_A=>FIRST"]); assert.equal(help.definition_lines, "definitions 1-5");
  const run = await readMethod(await load(sap.api, sap.query, args), { method_name: "RUN", limit: 2 });
  assert.deepEqual([run.object_type, run.object_name, run.include], ["CLAS", "ZCL_A", "implementations"]);
});
test("a part that is no complete ABAP of its own is named and the rest still mapped; the map of many forms fits", async () => {
  const half = system({ ...REPORT, ZREP_GONE: "  METHOD x.\nFORM broken." }), view = showProgram(await load(half.api, half.query, report({ whole: true })));
  assert.match(view.not_read[0], /^ZREP_GONE could not be read as ABAP: .*line 2 has no end/); assert.equal(view.classes.length, 1);
  const forms = Array.from({ length: 3000 }, (_, i) => "FORM a_form_with_a_long_name_" + i + ".\nENDFORM.").join("\n");
  const many = system({ ...REPORT, ZREP_F01: forms, ZREP_GONE: "*" }), map = showProgram(await load(many.api, many.query, report({ whole: true })));
  assert.equal(map.forms, "ZREP_F01 3000"); assert.match(map.left_out, /of forms in each part/); assert.ok(Buffer.byteLength(JSON.stringify(map)) < LIMIT);
});
