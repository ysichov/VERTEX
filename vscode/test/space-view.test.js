const test = require("node:test");
const assert = require("node:assert/strict");
const {callSpace, callDiagram, filterCalls, space} = require("../../org.vertex.abap.ui/resources/vertex-flow-graph.js");

test("Calls auto fits after layout and resize until the user changes zoom", async t => {
  let resize;
  globalThis.ResizeObserver = class { constructor(callback) { resize = callback; } observe() {} };
  t.after(() => { delete globalThis.ResizeObserver; });
  const box = {width:1600,height:500};
  const matrix = {a:1,b:0,c:0,d:1,e:0,f:0,multiply:()=>matrix,inverse:()=>matrix};
  const element = (x, width) => ({style:{},classList:{toggle() {}},setAttribute() {},querySelectorAll:()=>[],
    getBBox:()=>({x,y:0,width,height:100}),getCTM:()=>matrix});
  const first = element(0,984), later = element(1400,100), edge = element(984,416);
  const svg = {viewBox:{baseVal:box},style:{},getCTM:()=>matrix,
    setAttribute(_, value) {const [x,y,width,height]=value.split(" ").map(Number);Object.assign(box,{x,y,width,height});},
    querySelector: selector => selector==="g.node.call0"?first:selector==="g.node.call1"?later:edge};
  const viewport = {clientWidth:524,clientHeight:524,addEventListener() {}};
  const host = {querySelector:()=>svg,replaceChildren() {}};
  const autoFit = {classList:{toggle() {}},setAttribute() {}}, zoom = {}, zoomValue = {};
  let layouts=0;
  const graph = space(viewport,host,{},value=>value,()=>{},()=>false,{value:"1",max:"1"},{},
    async()=>{layouts++;return {svg:"<svg/>"};},assert.fail,{autoFit,zoom,zoomValue});
  const report={program:"ZREPORT",unit:"RUN"}, callee={program:"ZCALL",unit:"RUN"};
  const timeline=[{stack:[report]},{stack:[callee,report]}];
  graph.update(timeline,0);
  await Promise.resolve();
  assert.equal(zoomValue.value,"50%");
  assert.equal(later.style.visibility,"hidden");
  assert.equal(edge.style.visibility,"hidden");
  graph.update(timeline,1);
  assert.equal(later.style.visibility,"");
  assert.equal(edge.style.visibility,"");
  assert.equal(box.width,1516);
  graph.update(timeline,0);
  assert.equal(later.style.visibility,"hidden");
  assert.equal(edge.style.visibility,"hidden");
  assert.equal(layouts,1);
  viewport.clientWidth=274;
  resize();
  assert.equal(svg.style.width,"250px");
  zoom.value=75;
  zoom.oninput();
  resize();
  assert.equal(svg.style.width,"1200px");
  autoFit.onclick();
  assert.equal(svg.style.width,"250px");
});

test("Flow reconnects customer callbacks through hidden standard routines", () => {
  const nodes = [{id:"bseroot", owner:"ZREPORT"}, {id:"sap", owner:"SAPLSTD"}, {id:"cb", owner:"ZCALLBACK"}];
  const edges = [{from:"bseroot", to:"sap"}, {from:"sap", to:"cb"}, {from:"sap", to:"bseroot"}];
  const original = {nodes, edges, diagramEdges:edges};
  const filtered = filterCalls(original, node => node.owner.startsWith("Z"));
  assert.deepEqual(filtered.nodes, [nodes[0], nodes[2]]);
  assert.deepEqual(filtered.edges, [{from:"bseroot", to:"cb"}]);
  assert.deepEqual(filtered.diagramEdges, filtered.edges);
  assert.equal(original.edges.length, 3);
});

test("Mermaid draws only calls and edges reached at the replay position", () => {
  const steps = ["A", "AB", "AC", "ABC"].map(stack => ({
    stack: [...stack].reverse().map(program => ({program, unit: "RUN"}))
  }));
  const model = callSpace(steps, name => name);
  const before = callDiagram(model, 1);
  assert.deepEqual(before.nodes.map(node => node.owner), ["A", "B"]);
  assert.equal(before.edges.length, 1);
  assert.match(before.text, /^flowchart LR/);
  assert.equal(callDiagram(model, 1, "TD").text, before.text.replace("flowchart LR", "flowchart TD"));
  assert.match(before.text, /call0 --> call1/);
  assert.deepEqual(callDiagram(model, 3).nodes.map(node => node.owner), ["A", "B", "C"]);
  assert.equal(callDiagram(model, 3).edges.length, 3);
  assert.equal(callDiagram(model, 1).text, before.text);
});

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

test("Calls keeps the entry of each standard branch and preserves custom callbacks", () => {
  const frame = program => ({program,unit:"RUN"});
  const steps = [
    {stack:[frame("ZREPORT"),frame("SAPLBOOT_INNER"),frame("SAPLBOOT")]},
    {stack:[frame("ZREPORT")]},
    {stack:[frame("SAPLSTD"),frame("ZREPORT")]},
    {stack:[frame("ZCALLBACK"),frame("SAPLSTD_INNER"),frame("SAPLSTD"),frame("ZREPORT")]}
  ];
  const isStandard = item => item.program.startsWith("SAPL");
  const full = callSpace(steps, name => name, isStandard);
  assert.equal(full.nodes.find(node=>node.owner==="SAPLSTD").standard,true);
  const custom = callSpace(steps, name => name, isStandard, false);
  assert.deepEqual(custom.nodes.map(node=>node.owner),["SAPLBOOT","ZREPORT","SAPLSTD","ZCALLBACK"]);
  assert.deepEqual(custom.paths[0].path.map(node=>node.owner),["SAPLBOOT","ZREPORT"]);
  assert.deepEqual(custom.paths[3].path.map(node=>node.owner),["ZREPORT","SAPLSTD","ZCALLBACK"]);
  assert.deepEqual(custom.nodes.find(node=>node.owner==="ZCALLBACK").visits,[3]);
  assert.equal(custom.paths.length,steps.length);
  assert.equal(steps[3].stack.length,4);
});

test("3D depth limits use recorded levels before hiding standard frames", () => {
  const root = {program:"ZREPORT", unit:"RUN", level:1};
  const sap = {program:"SAPLSTD", unit:"RUN", level:2};
  const callback = {program:"ZCALLBACK", unit:"RUN", level:4};
  const steps = [{stack:[root]}, {stack:[callback,sap,root]}];
  const isStandard = frame => frame === sap;
  const limited = callSpace(steps, name => name, isStandard, false, 3);
  assert.deepEqual(limited.paths.map(step => step.path.map(node => node.owner)), [["ZREPORT"],["ZREPORT","SAPLSTD"]]);
  const expanded = callSpace(steps, name => name, isStandard, false, 4);
  assert.deepEqual(expanded.paths[1].path.map(node => node.owner), ["ZREPORT","SAPLSTD","ZCALLBACK"]);
  assert.deepEqual(expanded.nodes[2].visits, [1]);
  const legacy = [{stack:[{program:"B"},{program:"A"}]}];
  assert.deepEqual(callSpace(legacy, name => name, undefined, true, 1).nodes.map(node => node.owner), ["A"]);
});
