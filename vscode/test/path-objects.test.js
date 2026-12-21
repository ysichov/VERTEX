"use strict";
// Smart Debugger → Analysis: a breakpoint path goes into the function modules, submitted reports and forms of other
// programs it calls. Classes shows each as an object of its own; Methods shows events, forms and modules.
const test = require("node:test"), assert = require("node:assert/strict");
const { createParser } = require("../value-origin-linter"), { collectDemandSources } = require("../value-origin-demand");
const { analyze } = require("../value-origin"), { pathRows, siteRows } = require("../value-origin-points");
const { build } = require("../../org.vertex.abap.ui/resources/vertex-flow-graph.js");

const objects = {
  ZMAIN: ["PROG", `REPORT zmain.
INITIALIZATION.
  PERFORM init.
START-OF-SELECTION.
  CALL FUNCTION 'Z_FM'.
  SUBMIT zsub AND RETURN.
  PERFORM ext IN PROGRAM zother.
  SUBMIT (gv_name).
  CALL FUNCTION 'Z_LOST'.
FORM init.
  WRITE 1.
ENDFORM.`],
  Z_FM: ["FUNC", "FUNCTION z_fm.\n  zcl_a=>run( ).\nENDFUNCTION."],
  ZCL_A: ["CLAS", "CLASS zcl_a DEFINITION PUBLIC.\n  PUBLIC SECTION.\n    CLASS-METHODS run.\nENDCLASS.\nCLASS zcl_a IMPLEMENTATION.\n  METHOD run.\n    WRITE 1.\n  ENDMETHOD.\nENDCLASS."],
  ZSUB: ["PROG", "REPORT zsub.\nSTART-OF-SELECTION.\n  PERFORM s.\nFORM s.\n  CALL FUNCTION 'Z_DEEP'.\nENDFORM."],
  Z_DEEP: ["FUNC", "FUNCTION z_deep.\n  WRITE 1.\nENDFUNCTION."],
  ZOTHER: ["PROG", "REPORT zother.\nFORM ext.\n  WRITE 1.\nENDFORM."]
};

async function drawn(from = objects) {
  const parser = createParser(), read = [];
  try {
    const parse = async name => (await parser.parse({ id: name, name, objectName: name, objectType: from[name][0], include: "main", text: from[name][1] })).source;
    const target = { source: "ZMAIN", line: 3, variable: "", flowPath: true, flowRange: { from: 3, to: 12 }, flowBounds: { source: "ZMAIN", from: 3, to: 12 } };
    const result = await collectDemandSources([await parse("ZMAIN")], target, async (name, type) => {
      read.push(type + " " + name);
      if (!from[name]) { throw new Error(name + " was not found"); }
      return [await parse(name)];
    }, async () => []);
    const graph = analyze(result.sources, target);
    const path = { rows: pathRows(graph, result.sources), sites: siteRows(graph, result.sources), point: { url: "", line: 3 }, name: "ZMAIN", stopAt: null };
    return { read, warnings: result.warnings, of: mode => {
      const { nodes, edges } = build(path, mode).bseFlow, text = new Map(nodes.map(node => [node.id, node.text]));
      return { nodes, marks: edges.filter(edge => edge.destinations).map(edge => text.get(edge.from) + " > " + text.get(edge.to) + ": " + edge.destinations).sort(), edges: edges.map(edge => text.get(edge.from) + " > " + text.get(edge.to)) };
    } };
  } finally { await parser.close(); }
}

test("Classes shows reports, classes and function modules, each under what calls it", async () => {
  const { read, warnings, of } = await drawn();
  for (const wanted of ["FUNC Z_FM", "PROG ZSUB", "PROG ZOTHER", "FUNC Z_DEEP", "CLAS ZCL_A"]) { assert.ok(read.includes(wanted), read.join()); }
  assert.ok(warnings.some(text => /Z_LOST/.test(text)), "a module that cannot be read is said");
  assert.deepEqual(of("classes").edges.sort(), ["ZMAIN > ZOTHER", "ZMAIN > ZSUB", "ZMAIN > Z_FM", "ZSUB > Z_DEEP", "Z_FM > ZCL_A"]);
});

test("Methods shows events, forms and function modules with their own kinds", async () => {
  const { nodes, edges } = (await drawn()).of("methods");
  const kind = Object.fromEntries(nodes.map(node => [node.text, node.colorType]));
  assert.equal(kind["INITIALIZATION"], "event");
  assert.equal(kind["ZSUB=>START-OF-SELECTION"], "event");
  assert.equal(kind["INIT"], "form");
  assert.equal(kind["ZOTHER=>EXT"], "form");
  assert.equal(kind["Z_FM"], "func", "a module stands by its name, and its recording mask is that name");
  assert.ok(edges.includes("START-OF-SELECTION > ZSUB=>START-OF-SELECTION") && edges.includes("ZSUB=>S > Z_DEEP"), edges.join());
});

test("a report's INCLUDEs are part of it: their forms, local classes and events, each at its own file and line", async () => {
  const text = {
    ZINC: "REPORT zinc.\nINCLUDE <icon>.\nINCLUDE zinc_top.\nINITIALIZATION.\nINCLUDE zinc_init.\n  WRITE 2.\nINCLUDE zinc_f01.\nINCLUDE zinc_lost.",
    ZINC_TOP: "DATA gv TYPE i.\nCLASS lcl DEFINITION.\n  PUBLIC SECTION.\n    CLASS-METHODS run.\nENDCLASS.",
    ZINC_INIT: "  gv = 1.\nSTART-OF-SELECTION.\n  PERFORM work.",
    ZINC_F01: "INCLUDE zinc_f02.\nFORM work.\n  lcl=>run( ).\nENDFORM.",
    ZINC_F02: "CLASS lcl IMPLEMENTATION.\n  METHOD run.\n    CALL FUNCTION 'Z_FM'.\n  ENDMETHOD.\nENDCLASS."
  };
  const parser = createParser(), read = [];
  try {
    const parse = async source => (await parser.parse({ include: "main", ...source })).source;
    const target = { source: "ZINC", line: 1, variable: "", flowPath: true, flowRange: { from: 1, to: 8 }, flowBounds: { source: "ZINC", from: 1, to: 8 } };
    const result = await collectDemandSources([await parse({ id: "ZINC", name: "ZINC", objectName: "ZINC", objectType: "PROG", text: text.ZINC })], target,
      async name => [await parse({ id: name, name, objectName: name, objectType: objects[name][0], text: objects[name][1] })], async () => [],
      { loadInclude: async (program, include) => {
        read.push(include);
        if (!text[include]) { throw new Error(include + " was not found"); }
        return parse({ id: include, name: include, objectName: program, objectType: "PROG", programInclude: include, text: text[include] });
      } });
    assert.deepEqual(read.sort(), ["ZINC_F01", "ZINC_F02", "ZINC_INIT", "ZINC_LOST", "ZINC_TOP"], "nested ones too, a standard one not");
    assert.deepEqual(result.unreadIncludes, ["ZINC_LOST"], "one that cannot be read is said");
    const graph = analyze(result.sources, target), rows = pathRows(graph, result.sources), sites = siteRows(graph, result.sources);
    const at = rows.map(row => row.scope + " " + row.name + ":" + row.line);
    assert.ok(at.includes("ZINC→INITIALIZATION ZINC_INIT:1"), "the include stands under the event open at its INCLUDE: " + at.join());
    assert.ok(at.includes("ZINC→START-OF-SELECTION ZINC:6"), "the event the include opened goes on after it: " + at.join());
    assert.ok(at.includes("ZINC→WORK ZINC_F01:3"));
    const { nodes, edges } = build({ rows, sites, point: { url: "", line: 1 }, name: "ZINC", stopAt: null }, "methods").bseFlow;
    const name = new Map(nodes.map(node => [node.id, node.text]));
    assert.deepEqual(edges.map(edge => name.get(edge.from) + " > " + name.get(edge.to)),
      ["ZINC > INITIALIZATION", "ZINC > START-OF-SELECTION", "START-OF-SELECTION > WORK", "WORK > LCL=>RUN", "LCL=>RUN > Z_FM", "Z_FM > ZCL_A=>RUN"]);
  } finally { await parser.close(); }
});

test("AT SELECTION-SCREEN ON VALUE-REQUEST FOR is an event of its own, not the end of the one before it", async () => {
  const parser = createParser();
  try {
    const source = (await parser.parse({ include: "main", id: "ZEV", name: "ZEV", objectName: "ZEV", objectType: "PROG",
      text: "REPORT zev.\nPARAMETERS p TYPE i.\nAT SELECTION-SCREEN ON EXIT-COMMAND.\n  WRITE 1.\nAT SELECTION-SCREEN ON VALUE-REQUEST FOR p.\n  WRITE:\n    2." })).source;
    const rows = pathRows(analyze([source], { source: "ZEV", line: 1, variable: "", flowPath: true }), [source]);
    assert.deepEqual(rows.map(row => [row.scope, row.line, row.last_line]),
      [["ZEV→AT SELECTION-SCREEN ON EXIT-COMMAND", 4, 4], ["ZEV→AT SELECTION-SCREEN ON VALUE-REQUEST FOR P", 6, 7]]);
  } finally { await parser.close(); }
});

test("what SET HANDLER registers stands in a branch of its own, with what it calls, and is not a call of the statement", async () => {
  const own = {
    ZEVT: ["PROG", "REPORT zevt.\nSTART-OF-SELECTION.\n  zcl_v=>show( )."],
    ZCL_V: ["CLAS", `CLASS zcl_v DEFINITION PUBLIC INHERITING FROM zcl_base.
  PUBLIC SECTION.
    CLASS-METHODS show.
    CLASS-METHODS on_click FOR EVENT double_click OF cl_gui_alv_grid.
    CLASS-METHODS on_old FOR EVENT close OF cl_gui_alv_grid.
ENDCLASS.
CLASS zcl_v IMPLEMENTATION.
  METHOD show.
    SET HANDLER on_click zcl_d=>drag on_close FOR mo_alv.
    SET HANDLER on_old FOR mo_alv ACTIVATION space.
  ENDMETHOD.
  METHOD on_click.
    CALL FUNCTION 'Z_DEEP'.
  ENDMETHOD.
  METHOD on_old.
    WRITE 1.
  ENDMETHOD.
ENDCLASS.`],
    ZCL_D: ["CLAS", "CLASS zcl_d DEFINITION PUBLIC.\n  PUBLIC SECTION.\n    CLASS-METHODS drag FOR EVENT ondrag OF cl_gui_alv_grid.\nENDCLASS.\nCLASS zcl_d IMPLEMENTATION.\n  METHOD drag.\n    WRITE 1.\n  ENDMETHOD.\nENDCLASS."],
    ZCL_BASE: ["CLAS", "CLASS zcl_base DEFINITION PUBLIC.\n  PUBLIC SECTION.\n    CLASS-METHODS on_close FOR EVENT close OF cl_gui_alv_grid.\nENDCLASS.\nCLASS zcl_base IMPLEMENTATION.\n  METHOD on_close.\n    WRITE 1.\n  ENDMETHOD.\nENDCLASS."],
    Z_DEEP: objects.Z_DEEP
  };
  const parser = createParser();
  try {
    const parse = async name => (await parser.parse({ include: "main", id: name, name, objectName: name, objectType: own[name][0], text: own[name][1] })).source;
    const target = { source: "ZEVT", line: 1, variable: "", flowPath: true, flowRange: { from: 1, to: 3 } };
    const loaded = await collectDemandSources([await parse("ZEVT")], target, async name => [await parse(name)], async () => []);
    const graph = analyze(loaded.sources, target);
    const flow = { rows: pathRows(graph, loaded.sources), sites: siteRows(graph, loaded.sources), point: { url: "", line: 1 }, name: "ZEVT", stopAt: null };
    const links = (mode, sf = flow) => { const g = build(sf, mode), name = new Map(g.bseFlow.nodes.map(node => [node.id, node.text]));
      return { edges: g.bseFlow.edges.map(edge => name.get(edge.from) + " > " + name.get(edge.to)), said: g.said }; };
    assert.deepEqual(links("methods").edges, ["ZEVT > START-OF-SELECTION", "START-OF-SELECTION > ZCL_V=>SHOW", "ZEVT > Event handlers",
      "Event handlers > ZCL_V=>ON_CLICK", "ZCL_V=>ON_CLICK > Z_DEEP", "Event handlers > ZCL_D=>DRAG", "Event handlers > ZCL_BASE=>ON_CLOSE"]);
    assert.match(links("methods").said.join(), /Not drawn: 1 routine .*ZCL_V=>ON_OLD/, "a handler taken off is not registered");
    assert.deepEqual(links("classes").edges, ["ZEVT > ZCL_V", "ZCL_V > Z_DEEP", "ZCL_V > ZCL_D", "ZCL_V > ZCL_BASE"]);
    assert.ok(!links("methods", { ...flow, stopAt: { name: "ZCL_V", line: 9 } }).edges.some(edge => edge.includes("Event handlers")), "a path up to a breakpoint has no events in it");
  } finally { await parser.close(); }
});

test("a function module called with DESTINATION is marked on that call only, and modules have a kind of their own", async () => {
  const main = `REPORT zmain.
START-OF-SELECTION.
  PERFORM go.
  CALL FUNCTION 'Z_FM' EXPORTING destination = 1.
  CALL FUNCTION 'Z_ONE' STARTING NEW TASK 't' DESTINATION ls_rfc-dest EXPORTING a = 1.
  CALL FUNCTION 'Z_TWO' STARTING NEW TASK destination DESTINATION IN GROUP gv_group.
  CALL FUNCTION 'Z_TWO' IN BACKGROUND TASK DESTINATION 'NONE'.
FORM go.
  CALL FUNCTION 'Z_FM' DESTINATION lv_dest.
ENDFORM.`;
  const module = name => ["FUNC", "FUNCTION " + name + ".\n  WRITE 1.\nENDFUNCTION."];
  const { of } = await drawn({ ZMAIN: ["PROG", main], Z_FM: module("z_fm"), Z_ONE: module("z_one"), Z_TWO: module("z_two") });
  const marks = mode => of(mode).marks;
  assert.deepEqual(marks("methods"), ["GO > Z_FM: LV_DEST", "START-OF-SELECTION > Z_ONE: LS_RFC-DEST",
    "START-OF-SELECTION > Z_TWO: 'NONE'", "START-OF-SELECTION > Z_TWO: IN GROUP GV_GROUP,'NONE'"]);
  assert.deepEqual(marks("classes"), ["ZMAIN > Z_FM: LV_DEST", "ZMAIN > Z_ONE: LS_RFC-DEST", "ZMAIN > Z_TWO: IN GROUP GV_GROUP,'NONE'"]);
  assert.equal(of("classes").nodes.find(node => node.text === "Z_FM").colorType, "func");
});
