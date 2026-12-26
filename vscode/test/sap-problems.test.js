"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseSource } = require("../value-origin-linter");
const { analyze } = require("../sap-problems");

const source = (name, type, text) => parseSource({ id: name, name, objectName: name, objectType: type, text }).source;
const klass = (name, body, { definition = "", head = "" } = {}) => source(name, "CLAS", [
  "CLASS " + name + " DEFINITION PUBLIC " + head + ".", " PUBLIC SECTION.", definition, "ENDCLASS.",
  "CLASS " + name + " IMPLEMENTATION.", body, "ENDCLASS."].join("\n"));
const method = (name, ...lines) => [" METHOD " + name + ".", ...lines, " ENDMETHOD."].join("\n");
const report = (name, ...lines) => source(name, "PROG", ["REPORT " + name + ".", "START-OF-SELECTION.", ...lines].join("\n"));
const find = async (rule, ...sources) => (await analyze(sources)).findings.filter(f => f.rule === rule);
const reader = klass("ZCL_READER", method("get", "SELECT SINGLE matnr FROM mara INTO rv WHERE matnr = iv."),
  { definition: "METHODS get IMPORTING iv TYPE matnr RETURNING VALUE(rv) TYPE matnr." });

test("a SELECT below a loop is found through the calls, with the way to it", async () => {
  const middle = klass("ZCL_MIDDLE", method("run", "mo_reader->get( iv )."), { definition: "DATA mo_reader TYPE REF TO zcl_reader.\nMETHODS run IMPORTING iv TYPE matnr." });
  const [finding, ...rest] = await find("db-in-loop", reader, middle,
    report("ZREP", "DATA lo TYPE REF TO zcl_middle.", "CREATE OBJECT lo.", "DO 3 TIMES.", "lo->run( '1' ).", "ENDDO."));
  assert.equal(rest.length, 0);
  assert.equal(finding.confidence, "certain");
  assert.equal(finding.line, 6);
  assert.deepEqual(finding.evidence.map(e => e.open.name + ":" + e.open.line), ["ZREP:5", "ZREP:6", "ZCL_MIDDLE:8", "ZCL_READER:7"]);
});

test("a branch or an early exit on the way makes it possible, not certain", async () => {
  const at = async (...lines) => (await find("db-in-loop", report("ZREP", "DATA lv TYPE i.", "DO 3 TIMES.", ...lines, "ENDDO."))).map(f => f.confidence);
  assert.deepEqual(await at("SELECT SINGLE matnr FROM mara INTO lv."), ["certain"]);
  assert.deepEqual(await at("IF lv = 1.", "SELECT SINGLE matnr FROM mara INTO lv.", "ENDIF."), ["possible"]);
  assert.deepEqual(await at("CHECK lv = 1.", "SELECT SINGLE matnr FROM mara INTO lv."), ["possible"]);
});

test("LOOP AT reads its table once, WHILE its condition on every pass", async () => {
  const definition = "CLASS-METHODS rows RETURNING VALUE(rt) TYPE string_table.\nCLASS-METHODS more RETURNING VALUE(rv) TYPE abap_bool.";
  const db = klass("ZCL_DB", method("rows", "SELECT matnr FROM mara INTO TABLE rt.") + "\n" + method("more", "SELECT SINGLE matnr FROM mara INTO rv."), { definition });
  assert.equal((await find("db-in-loop", db, report("ZREP", "LOOP AT zcl_db=>rows( ) INTO DATA(lv).", "WRITE lv.", "ENDLOOP."))).length, 0);
  assert.equal((await find("db-in-loop", db, report("ZREP", "WHILE zcl_db=>more( ) = abap_true.", "WRITE 1.", "ENDWHILE."))).length, 1);
});

test("MODIFY and INSERT of an internal table are no database access", async () => {
  assert.equal((await find("db-in-loop", report("ZREP", "DATA lt TYPE TABLE OF mara.", "DATA ls TYPE mara.", "DO 3 TIMES.", "MODIFY lt FROM ls.", "INSERT ls INTO TABLE lt.", "ENDDO."))).length, 0);
  assert.equal((await find("db-in-loop", report("ZREP", "DATA ls TYPE mara.", "DO 3 TIMES.", "MODIFY ztab FROM ls.", "ENDDO."))).length, 1);
});

test("what fills an attribute once is no work of every pass", async () => {
  const cached = body => klass("ZCL_CACHE", method("get", ...body), { definition: "CLASS-DATA gv TYPE matnr.\nCLASS-METHODS get." });
  const loop = report("ZREP", "DO 3 TIMES.", "zcl_cache=>get( ).", "ENDDO.");
  assert.equal((await find("db-in-loop", cached(["IF gv IS INITIAL.", "SELECT SINGLE matnr FROM mara INTO gv.", "ENDIF."]), loop)).length, 0);
  assert.equal((await find("db-in-loop", cached(["IF gv IS NOT INITIAL.", "RETURN.", "ENDIF.", "SELECT SINGLE matnr FROM mara INTO gv."]), loop)).length, 0);
  assert.equal((await find("db-in-loop", cached(["SELECT SINGLE matnr FROM mara INTO gv."]), loop)).length, 1);
});

test("an inherited method and a chained call are followed", async () => {
  const child = klass("ZCL_CHILD", "", { head: "INHERITING FROM zcl_reader" });
  const factory = klass("ZCL_FACTORY", method("child", "CREATE OBJECT ro."), { definition: "CLASS-METHODS child RETURNING VALUE(ro) TYPE REF TO zcl_child." });
  const found = await find("db-in-loop", reader, child, factory, report("ZREP", "DO 3 TIMES.", "zcl_factory=>child( )->get( '1' ).", "ENDDO."));
  assert.equal(found.length, 1);
  assert.equal(found[0].evidence.at(-1).open.name, "ZCL_READER");
});

test("an interface leads to a SELECT only when every implementation has one", async () => {
  const face = source("ZIF_READ", "INTF", "INTERFACE zif_read PUBLIC.\n METHODS get.\nENDINTERFACE.");
  const implementation = (name, line) => klass(name, method("zif_read~get", line), { definition: "INTERFACES zif_read." });
  const loop = report("ZREP", "DATA lo TYPE REF TO zif_read.", "DO 3 TIMES.", "lo->get( ).", "ENDDO.");
  const select = "SELECT SINGLE matnr FROM mara INTO @DATA(lv).";
  assert.deepEqual((await find("db-in-loop", face, implementation("ZCL_A", select), implementation("ZCL_B", select), loop)).map(f => f.confidence), ["possible"]);
  assert.equal((await find("db-in-loop", face, implementation("ZCL_A", select), implementation("ZCL_B", "WRITE 1."), loop)).length, 0);
});

test("two programs with a FORM of one name keep both", async () => {
  const form = name => source(name, "PROG", "REPORT " + name + ".\nSTART-OF-SELECTION.\nDO 2 TIMES.\nPERFORM init.\nENDDO.\nFORM init.\nSELECT SINGLE matnr FROM mara INTO @DATA(lv).\nENDFORM.");
  const found = await find("db-in-loop", form("ZONE"), form("ZTWO"));
  assert.deepEqual(found.map(f => f.evidence.at(-1).open.name), ["ZONE", "ZTWO"]);
});

test("a remote call in a loop, not one started in its own task", async () => {
  const loop = call => report("ZREP", "DO 3 TIMES.", call, "ENDDO.");
  assert.equal((await find("rfc-in-loop", loop("CALL FUNCTION 'Z_REMOTE' DESTINATION 'X'."))).length, 1);
  assert.equal((await find("rfc-in-loop", loop("CALL FUNCTION 'Z_REMOTE' STARTING NEW TASK 'T' DESTINATION 'X'."))).length, 0);
  assert.equal((await find("rfc-in-loop", loop("CALL FUNCTION 'Z_LOCAL'."))).length, 0);
});

test("COMMIT in a loop and below another object, by statement or by BAPI", async () => {
  const save = klass("ZCL_SAVE", method("save", "UPDATE mara SET matnr = '1'.", "COMMIT WORK."), { definition: "CLASS-METHODS save." });
  const bapi = klass("ZCL_SAVE", method("save", "UPDATE mara SET matnr = '1'.", "CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'."), { definition: "CLASS-METHODS save." });
  for (const saving of [save, bapi]) {
    const { findings } = await analyze([saving, report("ZREP", "DO 3 TIMES.", "zcl_save=>save( ).", "ENDDO.")]);
    assert.deepEqual(findings.filter(f => f.rule.startsWith("commit")).map(f => f.rule), ["commit-in-loop", "commit-below"]);
  }
  // COMMIT WORK by another name: the caller decides.
  const only = klass("ZCL_SAVE", method("save", "COMMIT WORK."), { definition: "CLASS-METHODS save." });
  assert.equal((await find("commit-below", only, report("ZREP", "zcl_save=>save( )."))).length, 0);
});

const handled = (...lines) => report("ZREP", "DATA lx TYPE REF TO cx_root.", "TRY.", "WRITE 1.", ...lines, "ENDTRY.", "WRITE 2.");
test("an empty CATCH is reported unless the code says why", async () => {
  assert.equal((await find("swallowed-exception", handled("CATCH cx_root."))).length, 1);
  assert.equal((await find("swallowed-exception", handled("CATCH cx_root.", "\" no authority: the field stays empty"))).length, 0);
  assert.equal((await find("swallowed-exception", handled("CATCH cx_root ##NO_HANDLER."))).length, 0);
  assert.equal((await find("swallowed-exception", handled("CATCH cx_sy_itab_line_not_found."))).length, 0);
  assert.equal((await find("swallowed-exception", handled("CATCH cx_root.", "CLEAR sy-subrc."))).length, 0);
});

test("a CATCH that only writes the log is reported, through the package's own logger too", async () => {
  const logger = klass("ZCL_LOG", method("add", "CALL FUNCTION 'BAL_LOG_MSG_ADD'."), { definition: "CLASS-METHODS add IMPORTING iv TYPE string." });
  const found = await find("swallowed-exception", logger, handled("CATCH cx_root INTO lx.", "zcl_log=>add( lx->get_text( ) )."));
  assert.deepEqual(found.map(f => f.confidence), ["possible"]);
  assert.equal((await find("swallowed-exception", logger, handled("CATCH cx_root INTO lx.", "zcl_log=>add( lx->get_text( ) ).", "RETURN."))).length, 0);
});

test("an exception raised in a CATCH without PREVIOUS loses its cause", async () => {
  const count = async line => (await find("previous-lost", handled("CATCH cx_root INTO lx.", line))).length;
  assert.equal(await count("RAISE EXCEPTION TYPE zcx_app."), 1);
  assert.equal(await count("RAISE EXCEPTION NEW zcx_app( )."), 1);
  assert.equal(await count("RAISE EXCEPTION TYPE zcx_app EXPORTING previous = lx."), 0);
  assert.equal(await count("RAISE EXCEPTION lx."), 0);
  assert.equal((await find("previous-lost", report("ZREP", "RAISE EXCEPTION TYPE zcx_app."))).length, 0);
});

test("test classes are left out and what was not followed is told", async () => {
  const tests = klass("ZCL_TEST", method("t", "DO 3 TIMES.", "SELECT SINGLE matnr FROM mara INTO @DATA(lv).", "ENDDO."), { head: "FOR TESTING", definition: "METHODS t FOR TESTING." });
  const { findings, coverage } = await analyze([tests, report("ZREP", "zcl_missing=>run( ).", "cl_gui_frontend_services=>execute( ).")]);
  assert.deepEqual(findings, []);
  assert.equal(coverage.test_routines, 1);
  assert.deepEqual(coverage.unresolved.map(u => u.call), ["ZCL_MISSING=>RUN"]);
  assert.equal(coverage.standard, 1);
});

test("the analysis can be cancelled", async () => {
  await assert.rejects(analyze([reader], { cancelled: () => true }), /cancelled/);
});
