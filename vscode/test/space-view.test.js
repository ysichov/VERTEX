const test = require("node:test");
const assert = require("node:assert/strict");
const {callSpace} = require("../../org.vertex.abap.ui/resources/vertex-flow-graph.js");

test("3D groups repeated calls and preserves the caller at each replay step", () => {
  const steps = ["A","AB","ABL","ABL","A","AC","ACL"].map(s => ({
    stack: [...s].reverse().map(program => ({program,unit:"RUN"}))
  }));
  const graph = callSpace(steps, name => name);
  assert.equal(graph.nodes.length, 4);
  assert.equal(graph.edges.length, 4);
  assert.deepEqual(graph.nodes.find(n=>n.owner==="L").visits,[2,6]);
  assert.deepEqual(graph.paths[6].path.map(n=>n.owner),["A","C","L"]);
});

test("3D can hide SAP standard frames without renumbering the replay or losing a custom callback", () => {
  const frame = program => ({program,unit:"RUN"});
  const steps = [
    {stack:[frame("ZREPORT")]},
    {stack:[frame("SAPLSTD"),frame("ZREPORT")]},
    {stack:[frame("ZCALLBACK"),frame("SAPLSTD"),frame("ZREPORT")]}
  ];
  const isStandard = item => item.program === "SAPLSTD";
  const full = callSpace(steps, name => name, isStandard);
  assert.equal(full.nodes.find(node=>node.owner==="SAPLSTD").standard,true);
  const custom = callSpace(steps, name => name, isStandard, false);
  assert.deepEqual(custom.nodes.map(node=>node.owner),["ZREPORT","ZCALLBACK"]);
  assert.deepEqual(custom.paths[2].path.map(node=>node.owner),["ZREPORT","ZCALLBACK"]);
  assert.deepEqual(custom.nodes[1].visits,[2]);
  assert.equal(custom.paths.length,steps.length);
  assert.equal(steps[2].stack.length,3);
});

test("3D depth limits use recorded levels before hiding standard frames", () => {
  const root = {program:"ZREPORT", unit:"RUN", level:1};
  const sap = {program:"SAPLSTD", unit:"RUN", level:2};
  const callback = {program:"ZCALLBACK", unit:"RUN", level:4};
  const steps = [{stack:[root]}, {stack:[callback,sap,root]}];
  const isStandard = frame => frame === sap;
  const limited = callSpace(steps, name => name, isStandard, false, 3);
  assert.deepEqual(limited.paths.map(step => step.path.map(node => node.owner)), [["ZREPORT"],["ZREPORT"]]);
  const expanded = callSpace(steps, name => name, isStandard, false, 4);
  assert.deepEqual(expanded.paths[1].path.map(node => node.owner), ["ZREPORT","ZCALLBACK"]);
  assert.deepEqual(expanded.nodes[1].visits, [1]);
  const legacy = [{stack:[{program:"B"},{program:"A"}]}];
  assert.deepEqual(callSpace(legacy, name => name, undefined, true, 1).nodes.map(node => node.owner), ["A"]);
});
