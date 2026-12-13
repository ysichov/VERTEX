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
